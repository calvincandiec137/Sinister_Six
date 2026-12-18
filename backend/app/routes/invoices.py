"""Project invoice creation, persistence, and PDF export."""
from __future__ import annotations

import re
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..errors import AppError
from ..invoice.config import FREELANCER
from ..invoice.pdf import render
from ..models import Invoice, User
from ..schemas.api import Req
from ..services import proposals as proposal_svc
from ..services.common import get_project

router = APIRouter(prefix="/api/projects", tags=["Invoice builder"])


class InvoiceDetails(Req):
    invoice_number: str = Field(min_length=1, max_length=100)
    invoice_date: str = Field(default="", max_length=30)
    due_date: str = Field(default="", max_length=30)
    payment_terms: str = Field(default="", max_length=1000)
    currency: Literal["INR"] = "INR"
    client_address: str = Field(default="", max_length=2000)
    client_email: str = Field(default="", max_length=255)
    client_phone: str = Field(default="", max_length=100)
    client_gstin: str = Field(default="", max_length=100)
    title: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=5000)
    deliverables: str = Field(default="", max_length=5000)
    notes: str = Field(default="", max_length=5000)
    account_holder: str = Field(default="", max_length=200)
    bank_name: str = Field(default="", max_length=200)
    account_number: str = Field(default="", max_length=100)
    ifsc_code: str = Field(default="", max_length=50)
    branch_name: str = Field(default="", max_length=200)
    upi_id: str = Field(default="", max_length=200)
    payment_instructions: str = Field(default="", max_length=2000)


class RefreshAmount(Req):
    confirm: bool


def _proposal_amount(db: Session, project) -> tuple[Any, Decimal | None, int | None]:
    proposal = proposal_svc.get_proposal(db, project)
    if proposal is None or proposal.generated_at is None:
        return proposal, None, proposal.revision if proposal else None
    total = proposal_svc.serialise_proposal(proposal)["total"]
    return proposal, Decimal(total) if total is not None else None, proposal.revision


def _serialize(db: Session, project, invoice: Invoice | None) -> dict[str, Any]:
    proposal, current_amount, current_revision = _proposal_amount(db, project)
    data = None
    if invoice:
        data = {
            "id": invoice.id, "project_id": invoice.project_id, "proposal_id": invoice.proposal_id,
            "invoice_number": invoice.invoice_number, "amount": format(invoice.amount, "f"),
            "proposal_revision": invoice.proposal_revision, "currency": invoice.currency,
            "details": invoice.details, "created_at": invoice.created_at.isoformat(),
            "updated_at": invoice.updated_at.isoformat(),
        }
    return {
        "invoice": data,
        "freelancer": FREELANCER,
        "client_name": project.client.name,
        "project_name": project.name,
        "proposal_available": current_amount is not None,
        "current_proposal_amount": format(current_amount, "f") if current_amount is not None else None,
        "current_proposal_revision": current_revision,
        "amount_changed": bool(invoice and current_amount is not None and current_amount != invoice.amount),
        "can_create": invoice is None and current_amount is not None,
        "unavailable_reason": (None if current_amount is not None else
                                "Generate a Proposal with an Estimated Total before creating an invoice."),
    }


@router.get("/{project_id}/invoice", summary="Saved invoice and current proposal amount")
def get_invoice(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    invoice = db.scalars(select(Invoice).where(Invoice.project_id == project.id)).first()
    return _serialize(db, project, invoice)


@router.post("/{project_id}/invoice", status_code=201, summary="Create one invoice using the saved proposal amount")
def create_invoice(project_id: int, req: InvoiceDetails, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    if db.scalars(select(Invoice).where(Invoice.project_id == project.id)).first():
        raise AppError(409, "INVOICE_EXISTS", "An invoice already exists for this project. Open and edit the saved invoice.")
    proposal, amount, revision = _proposal_amount(db, project)
    if proposal is None or proposal.generated_at is None:
        raise AppError(409, "PROPOSAL_REQUIRED", "Generate a Proposal before creating an invoice.")
    if amount is None:
        raise AppError(409, "PROPOSAL_AMOUNT_REQUIRED", "The saved Proposal has no Estimated Total. Set an hourly rate and regenerate it first.")
    number = req.invoice_number.strip()
    if not number:
        raise AppError(422, "INVALID_INVOICE_NUMBER", "Invoice number is required.")
    if db.scalars(select(Invoice).where(Invoice.invoice_number == number)).first():
        raise AppError(409, "INVOICE_NUMBER_EXISTS", "That invoice number is already in use.")
    details = req.model_dump(exclude={"invoice_number", "currency"})
    details.update({"client_name": project.client.name, "project_name": project.name})
    invoice = Invoice(project_id=project.id, proposal_id=proposal.id, invoice_number=number,
                      amount=amount, proposal_revision=revision or 0, currency=req.currency.upper(), details=details)
    db.add(invoice)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "INVOICE_EXISTS", "An invoice or invoice number was created at the same time. Reload the invoice.")
    db.refresh(invoice)
    return _serialize(db, project, invoice)


@router.patch("/{project_id}/invoice", summary="Update manually entered invoice details")
def update_invoice(project_id: int, req: InvoiceDetails, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    invoice = db.scalars(select(Invoice).where(Invoice.project_id == project.id)).first()
    if not invoice:
        raise AppError(404, "INVOICE_NOT_FOUND", "Create an invoice before saving its details.")
    number = req.invoice_number.strip()
    if not number:
        raise AppError(422, "INVALID_INVOICE_NUMBER", "Invoice number is required.")
    other = db.scalars(select(Invoice).where(Invoice.invoice_number == number, Invoice.id != invoice.id)).first()
    if other:
        raise AppError(409, "INVOICE_NUMBER_EXISTS", "That invoice number is already in use.")
    invoice.invoice_number = number
    invoice.currency = req.currency.upper()
    client_name, project_name = invoice.details.get("client_name"), invoice.details.get("project_name")
    invoice.details = req.model_dump(exclude={"invoice_number", "currency"})
    invoice.details.update({"client_name": client_name or project.client.name, "project_name": project_name or project.name})
    db.commit()
    db.refresh(invoice)
    return _serialize(db, project, invoice)


@router.post("/{project_id}/invoice/refresh-amount", summary="Explicitly update invoice amount from current proposal")
def refresh_amount(project_id: int, req: RefreshAmount, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    invoice = db.scalars(select(Invoice).where(Invoice.project_id == project.id)).first()
    if not invoice:
        raise AppError(404, "INVOICE_NOT_FOUND", "No saved invoice exists for this project.")
    if not req.confirm:
        raise AppError(422, "CONFIRMATION_REQUIRED", "Explicit confirmation is required to replace the saved invoice amount.")
    proposal, amount, revision = _proposal_amount(db, project)
    if proposal is None or proposal.generated_at is None or amount is None:
        raise AppError(409, "PROPOSAL_AMOUNT_REQUIRED", "The current Proposal has no saved Estimated Total.")
    invoice.proposal_id = proposal.id
    invoice.amount = amount
    invoice.proposal_revision = revision or 0
    db.commit()
    db.refresh(invoice)
    return _serialize(db, project, invoice)


@router.get("/{project_id}/invoice/pdf", summary="Download saved invoice as PDF", response_class=Response,
            responses={200: {"content": {"application/pdf": {}}}})
def invoice_pdf(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    invoice = db.scalars(select(Invoice).where(Invoice.project_id == project.id)).first()
    if not invoice:
        raise AppError(404, "INVOICE_NOT_FOUND", "Save the invoice before downloading its PDF.")
    data = render({"invoice": {"invoice_number": invoice.invoice_number, "amount": format(invoice.amount, "f"),
                               "currency": invoice.currency, "details": invoice.details}})
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", invoice.details.get("client_name", "Client")).strip("_") or "Client"
    filename = f"Invoice_{invoice.invoice_number}_{slug}.pdf"
    return Response(content=data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})

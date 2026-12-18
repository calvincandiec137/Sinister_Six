"""Invoice Builder integration with saved project proposals."""
from __future__ import annotations

import io

import pytest

from .test_proposal import generated


def _details() -> dict:
    return {
        "invoice_number": "INV-2026-TEST", "invoice_date": "2026-12-18", "due_date": "2027-01-01",
        "payment_terms": "Due within 14 days", "currency": "INR", "client_address": "Pune, Maharashtra",
        "client_email": "client@example.com", "client_phone": "", "client_gstin": "",
        "title": "Website development", "description": "Development services", "deliverables": "Website and booking form",
        "notes": "Thank you", "account_holder": "", "bank_name": "", "account_number": "", "ifsc_code": "",
        "branch_name": "", "upi_id": "", "payment_instructions": "",
    }


def _priced_project(client) -> tuple[int, str]:
    pid, _ = generated(client)
    r = client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "2000"})
    assert r.status_code == 200, r.text
    return pid, r.json()["proposal"]["total"]


def test_invoice_save_reopen_amount_snapshot_and_pdf(client):
    pid, amount = _priced_project(client)
    base = f"/api/projects/{pid}/invoice"
    before = client.get(base).json()
    assert before["can_create"] and before["current_proposal_amount"] == amount
    assert before["freelancer"] == {
        "name": "Alex Morgan", "business_name": "Alex Morgan Creative Studio", "email": "alexmorgan@example.com",
        "phone": "+91 98765 43210", "address": "Mumbai, Maharashtra, India", "gstin": "Not provided",
    }
    created = client.post(base, json=_details())
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["invoice"]["amount"] == amount
    assert data["invoice"]["details"]["client_name"] == "Priya"
    assert client.post(base, json=_details()).status_code == 409

    updated_proposal = client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "3000"})
    assert updated_proposal.status_code == 200
    reopened = client.get(base).json()
    assert reopened["amount_changed"] is True
    assert reopened["invoice"]["amount"] == amount
    assert reopened["current_proposal_amount"] != amount

    saved_edit = _details()
    saved_edit["client_address"] = "Updated address"
    assert client.patch(base, json=saved_edit).json()["invoice"]["details"]["client_address"] == "Updated address"
    assert client.post(f"{base}/refresh-amount", json={"confirm": False}).status_code == 422
    refreshed = client.post(f"{base}/refresh-amount", json={"confirm": True}).json()
    assert refreshed["amount_changed"] is False
    assert refreshed["invoice"]["amount"] == refreshed["current_proposal_amount"]

    pypdf = pytest.importorskip("pypdf")
    pdf = client.get(f"{base}/pdf")
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    text = "\n".join(page.extract_text() for page in pypdf.PdfReader(io.BytesIO(pdf.content)).pages)
    assert "INV-2026-TEST" in text and "Alex Morgan Creative Studio" in text
    assert "Priya" in text and "Website and booking form" in text and "₹" in text


def test_invoice_requires_proposal_estimated_total(client):
    pid, _ = generated(client)
    base = f"/api/projects/{pid}/invoice"
    assert client.get(base).json()["can_create"] is False
    response = client.post(base, json=_details())
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PROPOSAL_AMOUNT_REQUIRED"
    invalid_currency = _details()
    invalid_currency["currency"] = "USD"
    assert client.post(base, json=invalid_currency).status_code == 422


def test_invoice_requires_a_saved_proposal(client):
    from .conftest import SALON

    created = client.post("/api/analyse", json={"text": SALON, "client_name": "Priya"})
    assert created.status_code == 201
    pid = created.json()["project"]["id"]
    base = f"/api/projects/{pid}/invoice"
    assert client.get(base).json()["can_create"] is False
    response = client.post(base, json=_details())
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PROPOSAL_REQUIRED"


def test_invoice_migration_creates_invoice_table(tmp_path, monkeypatch):
    from sqlalchemy import create_engine, inspect

    from app.config import get_settings
    from app.main import run_migrations

    url = f"sqlite:///{(tmp_path / 'invoice.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    run_migrations()
    assert "invoices" in inspect(create_engine(url)).get_table_names()

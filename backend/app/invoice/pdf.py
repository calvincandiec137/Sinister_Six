"""Printable invoice PDF generated from a saved invoice snapshot."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from fpdf import FPDF

from .config import FREELANCER

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
INK = (22, 32, 43)
MUTED = (95, 104, 116)
ACCENT = (38, 86, 120)
RULE = (220, 226, 232)
PANEL = (247, 249, 251)


class InvoiceDoc(FPDF):
    invoice_number = ""

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Noto", size=8)
        self.set_text_color(*MUTED)
        self.cell(0, 6, f"BriefReady · Invoice {self.invoice_number} · page {self.page_no()} of {{nb}}", align="C")


def render(ctx: dict[str, Any]) -> bytes:
    invoice = ctx["invoice"]
    details = invoice["details"]
    pdf = InvoiceDoc(format="A4", unit="mm")
    pdf.invoice_number = invoice["invoice_number"]
    pdf.set_title(f"Invoice {invoice['invoice_number']}")
    pdf.set_author("BriefReady")
    pdf.add_font("Noto", style="", fname=str(FONT_DIR / "NotoSans-Regular.ttf"))
    pdf.add_font("Noto", style="B", fname=str(FONT_DIR / "NotoSans-Bold.ttf"))
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(18, 18, 18)
    pdf.alias_nb_pages()
    pdf.add_page()
    width = pdf.epw

    def heading(text: str) -> None:
        if pdf.get_y() > pdf.h - pdf.b_margin - 22:
            pdf.add_page()
        pdf.ln(3)
        pdf.set_font("Noto", "B", 11)
        pdf.set_text_color(*INK)
        pdf.cell(0, 7, text, new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(*RULE)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
        pdf.ln(2)

    def line(label: str, value: Any) -> None:
        if value:
            pdf.set_font("Noto", "B", 9)
            pdf.set_text_color(*MUTED)
            pdf.cell(33, 5, f"{label}:")
            pdf.set_font("Noto", "", 9)
            pdf.set_text_color(*INK)
            pdf.multi_cell(width - 33, 5, str(value), new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Noto", "B", 8)
    pdf.set_text_color(*MUTED)
    pdf.cell(width, 5, "BRIEFREADY", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Noto", "B", 24)
    pdf.set_text_color(*INK)
    pdf.cell(width * .62, 12, "INVOICE")
    pdf.set_font("Noto", "B", 13)
    pdf.set_text_color(*ACCENT)
    pdf.cell(width * .38, 12, invoice["invoice_number"], align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(*ACCENT)
    pdf.set_line_width(.7)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
    pdf.set_line_width(.2)
    pdf.ln(5)

    col = (width - 12) / 2
    y = pdf.get_y()
    pdf.set_font("Noto", "B", 10)
    pdf.set_text_color(*INK)
    pdf.cell(col, 6, "FROM")
    pdf.set_x(pdf.l_margin + col + 12)
    pdf.cell(col, 6, "BILL TO", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Noto", "B", 11)
    pdf.cell(col, 6, FREELANCER["business_name"])
    pdf.set_x(pdf.l_margin + col + 12)
    pdf.cell(col, 6, details.get("client_name", ""), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Noto", "", 9)
    pdf.set_text_color(*MUTED)
    seller = [FREELANCER["name"], FREELANCER["email"], FREELANCER["phone"], FREELANCER["address"], f"GSTIN: {FREELANCER['gstin']}"]
    buyer = [details.get("client_address"), details.get("client_email"), details.get("client_phone"),
             f"GSTIN: {details['client_gstin']}" if details.get("client_gstin") else None]
    for i in range(max(len(seller), len([v for v in buyer if v]))):
        pdf.set_x(pdf.l_margin)
        pdf.cell(col, 5, seller[i] if i < len(seller) else "")
        pdf.set_x(pdf.l_margin + col + 12)
        value = buyer[i] if i < len(buyer) else ""
        pdf.multi_cell(col, 5, value or "", new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(max(pdf.get_y(), y + 34) + 5)

    heading("Invoice details")
    line("Invoice date", details.get("invoice_date"))
    line("Due date", details.get("due_date"))
    line("Project", details.get("project_name"))
    line("Subject", details.get("title"))
    line("Payment terms", details.get("payment_terms"))
    line("Currency", invoice["currency"])

    for title, key in (("Invoice description", "description"), ("Work and deliverables", "deliverables")):
        if details.get(key):
            heading(title)
            pdf.set_font("Noto", "", 9.5)
            pdf.set_text_color(*INK)
            pdf.multi_cell(width, 5.5, details[key])

    if pdf.get_y() > pdf.h - pdf.b_margin - 35:
        pdf.add_page()
    pdf.ln(5)
    y = pdf.get_y()
    pdf.set_fill_color(*PANEL)
    pdf.set_draw_color(*RULE)
    pdf.rect(pdf.l_margin, y, width, 25, style="DF")
    pdf.set_xy(pdf.l_margin + 7, y + 4)
    pdf.set_font("Noto", "B", 9)
    pdf.set_text_color(*MUTED)
    pdf.cell(width - 14, 5, "FINAL INVOICE AMOUNT", new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(pdf.l_margin + 7)
    pdf.set_font("Noto", "B", 18)
    pdf.set_text_color(*ACCENT)
    amount_label = f"₹ {invoice['amount']}" if invoice["currency"] == "INR" else f"{invoice['currency']} {invoice['amount']}"
    pdf.cell(width - 14, 10, amount_label, new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(y + 30)

    payment = [("Account holder", "account_holder"), ("Bank", "bank_name"), ("Account number", "account_number"),
               ("IFSC", "ifsc_code"), ("Branch", "branch_name"), ("UPI ID", "upi_id"), ("Instructions", "payment_instructions")]
    if any(details.get(k) for _, k in payment):
        heading("Payment information")
        for label, key in payment:
            line(label, details.get(key))
    if details.get("notes"):
        heading("Additional notes")
        pdf.set_font("Noto", "", 9.5)
        pdf.set_text_color(*INK)
        pdf.multi_cell(width, 5.5, details["notes"])
    return bytes(pdf.output())

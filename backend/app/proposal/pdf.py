"""Proposal PDF (fpdf2). Built only from saved proposal data. Embeds Noto Sans (SIL OFL), which has ₹.
Long tables break across pages with their header row repeated; cells wrap instead of clipping."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from fpdf import FPDF
from fpdf.enums import TableCellFillMode
from fpdf.fonts import FontFace

from .engine import fmt_inr

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
INK = (22, 32, 43)
MUTED = (95, 104, 116)
ACCENT = (38, 86, 120)
RULE = (220, 226, 232)
PANEL = (247, 249, 251)
TOTAL_FILL = (232, 240, 246)
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


class _Doc(FPDF):
    title_text = ""

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Noto", size=8)
        self.set_text_color(*MUTED)
        self.cell(0, 6, f"{self.title_text} · page {self.page_no()} of {{nb}}", align="C")


def _money(v: Any) -> str:
    return fmt_inr(Decimal(v)) if v is not None else "—"


def _hours(v: Any) -> str:
    d = Decimal(v)
    return f"{d.normalize():f} h" if d == d.to_integral() else f"{d:f} h"


def _render_redesigned(ctx: dict[str, Any]) -> bytes:
    """Render the clean quotation layout from saved proposal data."""
    pdf = _Doc(format="A4", unit="mm")
    pdf.title_text = f"Proposal · {ctx['project']}"
    pdf.set_title(f"Proposal: {ctx['project']}")
    pdf.set_author("BriefReady")
    pdf.add_font("Noto", style="", fname=str(FONT_DIR / "NotoSans-Regular.ttf"))
    pdf.add_font("Noto", style="B", fname=str(FONT_DIR / "NotoSans-Bold.ttf"))
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(18, 18, 18)
    pdf.alias_nb_pages()
    pdf.add_page()
    width = pdf.epw
    prop = ctx["proposal"]
    settings = ctx["settings"]
    gen: datetime | None = ctx.get("generated_at")
    client = ctx["client"] + (f" ({ctx['business']})" if ctx.get("business") else "")

    def heading(text: str) -> None:
        pdf.ln(4)
        pdf.set_font("Noto", "B", 12.5)
        pdf.set_text_color(*INK)
        pdf.cell(0, 8, text, new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(*RULE)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
        pdf.ln(2)

    def para(text: str, size: float = 10, color=INK, bold: bool = False) -> None:
        pdf.set_font("Noto", "B" if bold else "", size)
        pdf.set_text_color(*color)
        pdf.multi_cell(0, size * 0.55, text, new_x="LMARGIN", new_y="NEXT")

    def bullets(items: list[str], empty: str) -> None:
        pdf.set_font("Noto", "", 10)
        pdf.set_text_color(*INK)
        for item in items or [empty]:
            pdf.multi_cell(0, 5.5, f"•  {item}" if items else empty, new_x="LMARGIN", new_y="NEXT")

    # Project details
    pdf.set_font("Noto", "B", 22)
    pdf.set_text_color(*INK)
    pdf.multi_cell(0, 10, ctx["project"], new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Noto", "", 10)
    pdf.set_text_color(*MUTED)
    pdf.cell(0, 6, "Proposal", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    with pdf.table(col_widths=(1, 2.4, 1, 2.4), line_height=6,
                   borders_layout="NO_HORIZONTAL_LINES") as table:
        table.row(["Client", client, "Proposal date", gen.strftime("%d %b %Y") if gen else "To be agreed"])
        table.row(["Deadline", settings["deadline_date"] or "To be agreed", "Revision", str(ctx["revision"])])
    pdf.ln(5)

    # Two-column estimate table. Source text remains in the Work cell so no
    # traceability is lost while the visual hierarchy stays simple.
    heading("Project estimate")
    with pdf.table(col_widths=(4.8, 1.2), line_height=6, repeat_headings=1,
                   text_align=("LEFT", "RIGHT"), headings_style=FontFace(emphasis="BOLD", color=MUTED),
                   borders_layout="HORIZONTAL_LINES", cell_fill_mode=TableCellFillMode.NONE) as table:
        table.row(["Work", "Estimated hours"])
        component_style = FontFace(emphasis="BOLD", color=INK, fill_color=PANEL)
        subtotal_style = FontFace(emphasis="BOLD", color=MUTED)
        for component in prop["components"]:
            row = table.row(style=component_style)
            row.cell(component["name"], style=component_style)
            row.cell("", style=component_style)
            for task in component["tasks"]:
                source = task.get("source_text") or ""
                work = (f"{task['name']} — {source}"
                        if source and source not in ("Supporting task", "Added manually") else task["name"])
                table.row([work, _hours(task["hours"])])
            row = table.row(style=subtotal_style)
            row.cell(f"Subtotal: {component['name']} · {_money(component['cost'])}", style=subtotal_style)
            row.cell(_hours(component["hours"]), style=subtotal_style)
        total_style = FontFace(emphasis="BOLD", color=ACCENT, fill_color=TOTAL_FILL)
        row = table.row(style=total_style)
        row.cell("Total", style=total_style)
        row.cell(_hours(prop["total_hours"]), style=total_style)

    # Prominent pricing block below the estimate.
    if pdf.get_y() + 42 > pdf.h - pdf.b_margin:
        pdf.add_page()
    pdf.ln(7)
    y = pdf.get_y()
    pdf.set_fill_color(*PANEL)
    pdf.set_draw_color(*RULE)
    pdf.rect(pdf.l_margin, y, width, 38, style="DF")
    pdf.set_xy(pdf.l_margin + 7, y + 5)
    pdf.set_font("Noto", "B", 10)
    pdf.set_text_color(*MUTED)
    pdf.cell(width - 14, 5, "Illustrative project estimate", new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(pdf.l_margin + 7)
    pdf.set_font("Noto", "B", 21)
    pdf.set_text_color(*ACCENT)
    pdf.cell(width - 14, 10, _money(prop["total"]), new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(pdf.l_margin + 7)
    pdf.set_font("Noto", "", 9.5)
    pdf.set_text_color(*INK)
    pdf.cell(width - 14, 6,
             f"Estimated effort: {_hours(prop['total_hours'])}   ·   Hourly rate: {_money(ctx['hourly_rate'])}   ·   Total project cost: {_money(prop['total'])}",
             new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(y + 44)

    # Additional information follows the pricing summary.
    heading("Confirmed project scope")
    if ctx["scope"]:
        with pdf.table(col_widths=(1, 2.4), first_row_as_headings=True, line_height=5.5, repeat_headings=1,
                       headings_style=FontFace(emphasis="BOLD"), borders_layout="HORIZONTAL_LINES") as table:
            table.row(["Requirement", "Agreed"])
            for item in ctx["scope"]:
                table.row([item["label"], str(item["value"])])
    else:
        para("No confirmed requirements.", 10, MUTED)

    heading("Constraints and exclusions")
    constraint_lines = [f"{item['label']}: {item['value'] if item['value'] else item['status'].replace('_', ' ')}"
                        for item in ctx["constraints"]]
    bullets(constraint_lines, "No constraints recorded.")
    para("Not included", 10, MUTED, bold=True)
    bullets(ctx["exclusions"], "Nothing listed.")

    heading("Deadline")
    weekdays = ", ".join(WEEKDAYS[i] for i in settings["workdays"])
    schedule = [f"Start date: {settings['start_date'] or 'to be agreed'}",
                f"Deadline: {settings['deadline_date'] or 'to be agreed'}",
                f"Working pattern: {settings['hours_per_day']} hours a day, {weekdays}"]
    if ctx["deadline"].get("message"):
        schedule.append(ctx["deadline"]["message"])
    bullets(schedule, "")

    heading("Open questions")
    bullets([f"{item['label']} ({item['status']})" for item in ctx["open_questions"]],
            "None. Every item in the brief is settled.")
    heading("Estimate disclaimer")
    para("All hours are estimates based on the confirmed scope above. Work outside this scope, and any open "
         "question answered later, may change the estimate and will be quoted separately.", 9.5)
    return bytes(pdf.output())


def render(ctx: dict[str, Any]) -> bytes:
    return _render_redesigned(ctx)
    pdf = _Doc(format="A4", unit="mm")
    pdf.title_text = f"Proposal · {ctx['project']}"
    pdf.set_title(f"Proposal: {ctx['project']}")
    pdf.set_author("BriefReady")
    pdf.add_font("Noto", style="", fname=str(FONT_DIR / "NotoSans-Regular.ttf"))
    pdf.add_font("Noto", style="B", fname=str(FONT_DIR / "NotoSans-Bold.ttf"))
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(18, 18, 18)
    pdf.alias_nb_pages()
    pdf.add_page()
    width = pdf.epw

    def heading(text: str) -> None:
        pdf.ln(4)
        pdf.set_font("Noto", "B", 12.5)
        pdf.set_text_color(*INK)
        pdf.cell(0, 8, text, new_x="LMARGIN", new_y="NEXT")
        pdf.set_draw_color(*RULE)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.l_margin + width, pdf.get_y())
        pdf.ln(2)

    def para(text: str, size: float = 10, color=INK, bold: bool = False) -> None:
        pdf.set_font("Noto", "B" if bold else "", size)
        pdf.set_text_color(*color)
        pdf.multi_cell(0, size * 0.55, text, new_x="LMARGIN", new_y="NEXT")

    def bullets(items: list[str], empty: str) -> None:
        pdf.set_font("Noto", "", 10)
        pdf.set_text_color(*INK)
        for it in items or [empty]:
            pdf.multi_cell(0, 5.5, f"•  {it}" if items else empty, new_x="LMARGIN", new_y="NEXT")

    # --- project details
    pdf.set_font("Noto", "B", 22)
    pdf.set_text_color(*INK)
    pdf.multi_cell(0, 10, ctx["project"], new_x="LMARGIN", new_y="NEXT")
    gen: datetime | None = ctx.get("generated_at")
    client = ctx["client"] + (f" ({ctx['business']})" if ctx.get("business") else "")
    pdf.set_font("Noto", "", 10)
    pdf.set_text_color(*MUTED)
    pdf.cell(0, 6, "Proposal", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    with pdf.table(col_widths=(1, 2.4, 1, 2.4), line_height=6,
                   borders_layout="NO_HORIZONTAL_LINES") as t:
        t.row(["Client", client, "Proposal date", gen.strftime("%d %b %Y") if gen else "To be agreed"])
        t.row(["Deadline", ctx["settings"]["deadline_date"] or "To be agreed", "Revision", str(ctx["revision"])])
    pdf.ln(5)

    prop = ctx["proposal"]
    settings = ctx["settings"]

    # --- summary
    heading("Summary")
    with pdf.table(col_widths=(1, 1, 1), first_row_as_headings=True, line_height=6,
                   headings_style=FontFace(emphasis="BOLD", color=MUTED), borders_layout="HORIZONTAL_LINES") as t:
        t.row(["Total estimate", "Total hours", "Hourly rate"])
        t.row([_money(prop["total"]), _hours(prop["total_hours"]), f"{_money(ctx['hourly_rate'])} per hour"])

    # --- scope
    heading("Confirmed scope")
    if ctx["scope"]:
        with pdf.table(col_widths=(1, 2.4), first_row_as_headings=True, line_height=5.5, repeat_headings=1,
                       headings_style=FontFace(emphasis="BOLD"), borders_layout="HORIZONTAL_LINES") as t:
            t.row(["Requirement", "Agreed"])
            for r in ctx["scope"]:
                t.row([r["label"], str(r["value"])])
    else:
        para("No confirmed requirements.", 10, MUTED)

    heading("Not included")
    bullets(ctx["exclusions"], "Nothing listed.")
    heading("Open questions (not priced)")
    bullets([f"{q['label']} ({q['status']})" for q in ctx["open_questions"]], "None. Every item in the brief is settled.")

    # --- work breakdown
    heading("Work breakdown and pricing")
    with pdf.table(col_widths=(2.6, 1.7, 0.8, 1.2), first_row_as_headings=True, line_height=5.5, repeat_headings=1,
                   text_align=("LEFT", "LEFT", "RIGHT", "RIGHT"), headings_style=FontFace(emphasis="BOLD"),
                   borders_layout="HORIZONTAL_LINES", cell_fill_mode=TableCellFillMode.NONE) as t:
        t.row(["Task", "Source", "Hours", "Cost"])
        comp_style = FontFace(emphasis="BOLD", color=INK, fill_color=(239, 232, 219))
        sub_style = FontFace(emphasis="BOLD", color=MUTED)
        for comp in prop["components"]:
            row = t.row(style=comp_style)
            row.cell(comp["name"], colspan=4, style=comp_style)
            for task in comp["tasks"]:
                t.row([task["name"], task["source_text"], _hours(task["hours"]), _money(task["cost"])])
            row = t.row(style=sub_style)
            row.cell(f"Subtotal: {comp['name']}", colspan=2, style=sub_style)
            row.cell(_hours(comp["hours"]), style=sub_style)
            row.cell(_money(comp["cost"]), style=sub_style)
        total_style = FontFace(emphasis="BOLD", color=ACCENT)
        row = t.row(style=total_style)
        row.cell("Total", colspan=2, style=total_style)
        row.cell(_hours(prop["total_hours"]), style=total_style)
        row.cell(_money(prop["total"]), style=total_style)
    para(f"Rate: {_money(ctx['hourly_rate'])} per hour. Each task's cost is its hours multiplied by the rate, rounded "
         "to the paisa; subtotals and the total are sums of those task costs.", 8.5, MUTED)

    # --- schedule and constraints
    heading("Schedule")
    wd = ", ".join(WEEKDAYS[i] for i in settings["workdays"])
    lines = [f"Start date: {settings['start_date'] or 'to be agreed'}",
             f"Deadline: {settings['deadline_date'] or 'to be agreed'}",
             f"Working pattern: {settings['hours_per_day']} hours a day, {wd}"]
    if ctx["deadline"].get("message"):
        lines.append(ctx["deadline"]["message"])
    bullets(lines, "")
    heading("Constraints")
    bullets([f"{c['label']}: {c['value'] if c['value'] else c['status'].replace('_', ' ')}" for c in ctx["constraints"]],
            "None recorded.")

    heading("Notes")
    para("All hours are estimates based on the confirmed scope above. Work outside this scope, and any open "
         "question answered later, may change the estimate and will be quoted separately.", 9.5)
    return bytes(pdf.output())

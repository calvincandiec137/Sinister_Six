"""Project-type requirement templates for the Dynamic Missing Information Engine.

These are RECOMMENDATIONS, not client statements. Items loaded from a template start as
"missing" and can only become Confirmed through an explicit user action or a reviewed reply.
All templates are configurable here; they are provisional defaults pending owner review.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class TemplateItem:
    id: str
    label: str
    description: str
    category: str
    priority: str  # critical | important | optional
    blocking: bool
    question: str
    options: tuple[str, ...] = ()


@dataclass(frozen=True)
class ProjectTemplate:
    id: str
    label: str
    keywords: tuple[str, ...]  # used only to SUGGEST a type; the user confirms it
    items: tuple[TemplateItem, ...] = ()
    not_applicable: tuple[str, ...] = field(default_factory=tuple)  # canonical ids N/A by default


def _q(text: str, *opts: str) -> tuple[str, tuple[str, ...]]:
    if opts:
        letters = "abcdefgh"
        text = text + " " + " ".join(f"({letters[i]}) {o}" for i, o in enumerate(opts))
    return text, opts


def _item(id: str, label: str, desc: str, category: str, priority: str, blocking: bool, q: str, *opts: str) -> TemplateItem:
    text, options = _q(q, *opts)
    return TemplateItem(id, label, desc, category, priority, blocking, text, options)


TEMPLATES: tuple[ProjectTemplate, ...] = (
    ProjectTemplate(
        "business_website", "Business website",
        (r"\bwebsite\b", r"\bsite\b"),
        (
            _item("contact_method", "Contact method", "How visitors should reach the business.", "Features", "important", False,
                  "How should visitors contact you? (a) contact form (b) WhatsApp button (c) phone and email only (d) not sure, suggest"),
        ),
    ),
    ProjectTemplate(
        "booking_website", "Booking website",
        (r"\bbook(?:ing)?s?\b", r"\bappointments?\b", r"\bslots?\b", r"\bsalon\b", r"\bclinic\b"),
        (
            _item("booking_flow", "Booking confirmation flow", "How a booking is confirmed (instant, manual approval).", "Features", "critical", True,
                  "How should bookings be confirmed? (a) instantly (b) I approve each one (c) by phone (d) not sure, suggest"),
            _item("booking_notifications", "Booking notifications", "Who is notified of new bookings and how.", "Features", "important", False,
                  "How should you be told about new bookings? (a) email (b) WhatsApp (c) SMS (d) not sure, suggest"),
            _item("booking_payment", "Payment at booking", "Whether customers pay when booking.", "Integrations", "optional", False,
                  "Should customers pay when they book? (a) yes, full amount (b) a deposit (c) no, pay at visit (d) not sure, suggest"),
        ),
    ),
    ProjectTemplate(
        "ecommerce", "E-commerce website",
        (r"\be-?commerce\b", r"\bonline\s+(?:store|shop)\b", r"\bsell\b", r"\bproducts?\b", r"\bcart\b", r"\bcheckout\b"),
        (
            _item("payment_gateway", "Payment gateway", "Which payment provider takes payments.", "Integrations", "critical", True,
                  "Which payment provider should we use? (a) Razorpay (b) Stripe (c) PayPal (d) not sure, suggest"),
            _item("product_catalogue", "Product catalogue", "Number of products and who enters them.", "Content", "critical", True,
                  "How many products will you sell at launch, and who adds them? (a) under 20 (b) 20 to 100 (c) over 100 (d) not sure, suggest"),
            _item("shipping", "Shipping", "Shipping method, zones and provider integration.", "Integrations", "important", True,
                  "How will orders be shipped? (a) a shipping partner (b) I deliver myself (c) digital products only (d) not sure, suggest"),
            _item("product_variants", "Product variants", "Sizes, colours or other options per product.", "Features", "important", False,
                  "Do products come in sizes or colours? (a) yes (b) no (c) some products (d) not sure, suggest"),
            _item("returns_policy", "Return and refund policy", "Who writes the return and refund policy.", "Content", "important", False,
                  "Do you already have a return and refund policy? (a) yes (b) no, please help (c) no returns (d) not sure, suggest"),
            _item("admin_dashboard", "Admin dashboard", "How the owner manages orders and products.", "Features", "important", False,
                  "Do you need an admin dashboard to manage orders? (a) yes (b) no (c) not sure, suggest"),
        ),
    ),
    ProjectTemplate(
        "portfolio", "Portfolio website",
        (r"\bportfolio\b", r"\bshowcase\b", r"\bphotographer\b", r"\bartist\b", r"\bdesigner\b"),
        (
            _item("portfolio_sections", "Portfolio sections", "Which work categories or sections to show.", "Content", "critical", True,
                  "Which sections should the portfolio have? (a) projects only (b) projects and about (c) projects, about and services (d) not sure, suggest"),
            _item("contact_form", "Contact form", "Whether visitors can send enquiries.", "Features", "important", False,
                  "Do you want a contact form? (a) yes (b) no, email link only (c) not sure, suggest"),
            _item("self_editing", "Self editing", "Whether the owner edits content after launch.", "Responsibilities", "important", False,
                  "Will you add new work yourself after launch? (a) yes (b) no, you will (c) not sure, suggest"),
        ),
    ),
    ProjectTemplate(
        "landing_page", "Landing page",
        (r"\blanding\s+page\b", r"\bone[\s-]page\b", r"\bsingle[\s-]page\b"),
        (
            _item("call_to_action", "Call to action", "The single action visitors should take.", "Features", "critical", True,
                  "What should visitors do on the page? (a) fill a form (b) call or WhatsApp (c) buy now (d) not sure, suggest"),
            _item("lead_destination", "Lead destination", "Where form submissions go.", "Integrations", "important", False,
                  "Where should enquiries be sent? (a) email (b) WhatsApp (c) a spreadsheet (d) not sure, suggest"),
            _item("analytics", "Analytics", "Visitor and conversion tracking.", "Integrations", "optional", False,
                  "Do you need visitor tracking? (a) yes (b) no (c) not sure, suggest"),
        ),
        not_applicable=(),
    ),
    ProjectTemplate(
        "crm", "CRM",
        (r"\bcrm\b", r"\bleads?\b", r"\bpipeline\b", r"\bsales\s+team\b"),
        (
            _item("user_roles", "User roles", "Which kinds of users exist.", "Access", "critical", True,
                  "Which kinds of users will use the system? (a) admin only (b) admin and sales staff (c) admin, managers and staff (d) not sure, suggest"),
            _item("lead_lifecycle", "Lead lifecycle", "The stages a lead moves through.", "Workflow", "critical", True,
                  "Which stages does a lead go through? (a) new, contacted, won or lost (b) a custom list I will share (c) not sure, suggest"),
            _item("permissions", "Permissions", "Who can see and edit which records.", "Access", "important", True,
                  "Should staff see only their own leads? (a) yes (b) no, everyone sees all (c) not sure, suggest"),
            _item("notifications", "Notifications", "Alerts for follow-ups and new leads.", "Features", "important", False,
                  "Which alerts do you need? (a) email (b) in-app (c) WhatsApp (d) not sure, suggest"),
            _item("reports", "Reports", "Which reports the team needs.", "Features", "important", False,
                  "Which reports do you need? (a) leads by stage (b) sales by person (c) both (d) not sure, suggest"),
            _item("integrations", "Integrations", "Other systems to connect.", "Integrations", "optional", False,
                  "Should it connect to other tools? (a) email (b) WhatsApp (c) accounting (d) not sure, suggest"),
        ),
        not_applicable=("domain",),
    ),
    ProjectTemplate("other", "Other / not sure", ()),
)

TEMPLATES_BY_ID: dict[str, ProjectTemplate] = {t.id: t for t in TEMPLATES}

# More specific templates are checked first when suggesting a type.
_SUGGEST_ORDER = ("ecommerce", "crm", "portfolio", "landing_page", "booking_website", "business_website")


def suggest_project_type(text: str) -> str | None:
    """Keyword-based SUGGESTION only. The user must confirm before the template drives anything
    beyond the suggested-checklist preview."""
    for tid in _SUGGEST_ORDER:
        tpl = TEMPLATES_BY_ID[tid]
        if any(re.search(k, text, re.IGNORECASE) for k in tpl.keywords):
            return tid
    return None

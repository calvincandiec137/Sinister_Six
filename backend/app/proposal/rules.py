"""Proposal Builder rules: the ONE place for estimate values, components and feature matching.

Hours = base hours x complexity x quantity, rounded to the nearest 0.5 h.
Quantity applies only to repeatable items (pages). Supporting tasks always use complexity Low (1).
Nothing here calls a model or an external service.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

COMPLEXITY: dict[str, Decimal] = {"low": Decimal("1"), "medium": Decimal("1.5"), "high": Decimal("2")}
HOURS_STEP = Decimal("0.5")

DEFAULT_HOURS_PER_DAY = Decimal("6")
DEFAULT_WORKDAYS = [0, 1, 2, 3, 4]  # Monday..Friday (date.weekday())

# Component display order for generated tasks.
COMPONENTS = ["Discovery and design", "Pages", "Features", "Booking", "Payments", "Quality and launch", "Custom features"]
CUSTOM_COMPONENT = "Custom features"


@dataclass(frozen=True)
class TaskRule:
    name: str
    component: str
    base_hours: Decimal


# Stable task keys. Changing a key makes regeneration treat it as a new task.
TASKS: dict[str, TaskRule] = {
    "analysis.requirements": TaskRule("Requirement analysis", "Discovery and design", Decimal("3")),
    "design.wireframes": TaskRule("Wireframing", "Discovery and design", Decimal("4")),
    "design.ui": TaskRule("UI design", "Discovery and design", Decimal("6")),
    "pages.responsive": TaskRule("Responsive pages", "Pages", Decimal("2")),
    "contact.form": TaskRule("Contact form", "Features", Decimal("4")),
    "auth.login": TaskRule("Authentication", "Features", Decimal("6")),
    "data.database": TaskRule("Database integration", "Features", Decimal("4")),
    "booking.interface": TaskRule("Booking interface", "Booking", Decimal("3")),
    "booking.validation": TaskRule("Booking validation", "Booking", Decimal("2")),
    "booking.logic": TaskRule("Booking logic", "Booking", Decimal("4")),
    "booking.persistence": TaskRule("Booking persistence", "Booking", Decimal("2")),
    "booking.testing": TaskRule("Booking testing", "Booking", Decimal("2")),
    "payment.integration": TaskRule("Payment integration", "Payments", Decimal("8")),
    "seo.basic": TaskRule("Basic SEO", "Quality and launch", Decimal("3")),
    "qa.functional": TaskRule("Functional testing", "Quality and launch", Decimal("4")),
    "launch.deployment": TaskRule("Deployment", "Quality and launch", Decimal("3")),
    "launch.documentation": TaskRule("Documentation", "Quality and launch", Decimal("2")),
}


@dataclass(frozen=True)
class FeatureRule:
    name: str
    tasks: tuple[str, ...]
    repeatable: bool = False  # quantity applies (pages)
    supporting: bool = False  # always suggested, complexity fixed at Low
    keywords: tuple[str, ...] = ()  # matched in CONFIRMED decision values / quotes
    templates: tuple[str, ...] = ()  # confirmed checklist items that imply this feature
    decisions: tuple[str, ...] = ()  # confirmed canonical decisions that imply this feature
    default_complexity: str = "medium"
    unit: str = ""  # label for the quantity, e.g. "pages"


FEATURES: dict[str, FeatureRule] = {
    "requirement_analysis": FeatureRule("Requirement analysis", ("analysis.requirements",), supporting=True),
    "design": FeatureRule("Wireframes and UI design", ("design.wireframes", "design.ui"),
                          decisions=("design_brand", "pages")),
    "pages": FeatureRule("Responsive pages", ("pages.responsive",), repeatable=True, decisions=("pages",),
                         default_complexity="medium", unit="pages"),
    "contact_form": FeatureRule("Contact form", ("contact.form",),
                                keywords=("contact form", "enquiry form", "inquiry form", "contact us form", "lead form"),
                                templates=("contact_form", "lead_destination")),
    "authentication": FeatureRule("Authentication", ("auth.login",),
                                  keywords=("login", "log in", "sign in", "sign-in", "signup", "sign up", "user account",
                                            "member area", "members area"),
                                  templates=("user_roles", "permissions")),
    "database": FeatureRule("Database integration", ("data.database",),
                            keywords=("database", "admin panel", "admin dashboard", "crm", "store records", "inventory"),
                            templates=("admin_dashboard", "product_catalogue")),
    "booking": FeatureRule("Online booking", ("booking.interface", "booking.validation", "booking.logic",
                                              "booking.persistence", "booking.testing"),
                           keywords=("booking", "book online", "appointment", "reservation", "slot"),
                           templates=("booking_flow", "booking_notifications")),
    "payment": FeatureRule("Payment integration", ("payment.integration",),
                           keywords=("payment", "pay online", "upi", "razorpay", "stripe", "paytm", "checkout", "card payment"),
                           templates=("payment_gateway", "booking_payment")),
    "seo": FeatureRule("Basic SEO", ("seo.basic",), keywords=("seo", "google search", "search engine", "rank on google")),
    "functional_testing": FeatureRule("Functional testing", ("qa.functional",), supporting=True),
    "deployment": FeatureRule("Deployment", ("launch.deployment",), supporting=True),
    "documentation": FeatureRule("Documentation", ("launch.documentation",), supporting=True),
}

# A keyword is ignored when one of these appears within the three words before it ("no payment").
NEGATIONS = ("no", "not", "without", "none", "don't", "dont", "never", "skip")

NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "eighteen": 18, "nineteen": 19, "twenty": 20, "single": 1, "a": 1,
}

# Decisions that make up the brief's constraints section in the PDF.
CONSTRAINT_DECISIONS = ("deadline", "budget", "revisions", "hosting", "domain", "content_owner", "maintenance", "approver")

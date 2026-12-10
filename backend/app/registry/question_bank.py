"""Clarification question bank. Wording is copied verbatim from the existing frontend
(frontend/src/mock/fixtures.ts, QUESTION_BANK) so questions stay identical across the app."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class BankQuestion:
    id: str
    text: str
    options: tuple[str, ...]
    closes: tuple[str, ...]


QUESTION_BANK: tuple[BankQuestion, ...] = (
    BankQuestion("q_pages", "How many pages? (a) 1 (b) 3 to 5 (c) 6 to 10 (d) not sure, suggest",
                 ("1", "3 to 5", "6 to 10", "not sure, suggest"), ("pages",)),
    BankQuestion("q_features", "Which features do you need? (a) booking (b) contact form (c) online payment (d) not sure, suggest",
                 ("booking", "contact form", "online payment", "not sure, suggest"), ("features",)),
    BankQuestion("q_budget", "What budget range do you have? (a) under INR 20,000 (b) INR 20,000 to 40,000 (c) above INR 40,000 (d) not sure, suggest",
                 ("under INR 20,000", "INR 20,000 to 40,000", "above INR 40,000", "not sure, suggest"), ("budget",)),
    BankQuestion("q_revisions_approver", "How many rounds of changes do you expect, and who gives final approval? (a) 1 round (b) 2 rounds (c) 3 rounds (d) not sure, suggest",
                 ("1 round", "2 rounds", "3 rounds", "not sure, suggest"), ("revisions", "approver")),
    BankQuestion("q_hosting_domain", "Do you already have a domain and hosting? (a) both (b) domain only (c) neither (d) not sure, suggest",
                 ("both", "domain only", "neither", "not sure, suggest"), ("hosting", "domain")),
    BankQuestion("q_content_owner", "Who will supply the text and photos? (a) you (b) I will write them (c) both (d) not sure, suggest",
                 ("you", "I will write them", "both", "not sure, suggest"), ("content_owner",)),
    BankQuestion("q_design", "Do you have a logo, colours or a website you like? (a) logo and colours (b) a reference site (c) neither (d) not sure, suggest",
                 ("logo and colours", "a reference site", "neither", "not sure, suggest"), ("design_brand",)),
    BankQuestion("q_acceptance", "When should we call the website done? (a) when I approve it (b) when it is live (c) when every feature works (d) not sure, suggest",
                 ("when I approve it", "when it is live", "when every feature works", "not sure, suggest"), ("acceptance",)),
    BankQuestion("q_maintenance", "Who will update the website after launch? (a) I will (b) you will (c) no updates planned (d) not sure, suggest",
                 ("I will", "you will", "no updates planned", "not sure, suggest"), ("maintenance",)),
)

# Deadline has no bank question in the original fixtures; this one is new (provisional).
DEADLINE_QUESTION = BankQuestion(
    "q_deadline", "When do you need it live? (a) within 2 weeks (b) within a month (c) a specific date (d) not sure, suggest",
    ("within 2 weeks", "within a month", "a specific date", "not sure, suggest"), ("deadline",),
)

ALL_BANK: tuple[BankQuestion, ...] = QUESTION_BANK + (DEADLINE_QUESTION,)

# Fixed template for Scope Guard "Ask client to confirm" (Part 9.9). Never rewritten by an LLM.
SCOPE_CONFIRM_TEMPLATE = (
    "You mentioned '{quote}'. Should we add it to the project? "
    "(a) yes, add it (b) no, maybe later (c) let's talk"
)

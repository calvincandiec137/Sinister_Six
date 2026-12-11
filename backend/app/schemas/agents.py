"""Strict schemas for model outputs (one per agent). extra="forbid" everywhere."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# Agent 1 — Extractor
class ExtractItem(_Strict):
    decision_id: str = Field(min_length=1, max_length=60)
    quote: str = Field(min_length=1, max_length=1000)


class ExtractorOutput(_Strict):
    items: list[ExtractItem]
    vague_terms: list[str]


# Agent 2 — Reply Matcher
class ReplyMatch(_Strict):
    decision_id: str = Field(min_length=1, max_length=60)
    quote: str = Field(min_length=1, max_length=1000)


class NewScopeItem(_Strict):
    text: str = Field(min_length=1, max_length=300)
    quote: str = Field(min_length=1, max_length=1000)


class ReplyMatcherOutput(_Strict):
    matches: list[ReplyMatch]
    new_scope: list[NewScopeItem]


# Agent 3 — Drafter
class WrapperVariant(_Strict):
    tone: Literal["short", "friendly", "formal"]
    subject: str | None
    greeting: str
    intro: str
    closing: str


class DrafterOutput(_Strict):
    variants: list[WrapperVariant]


# Missing Information Engine — AI project-type suggestion (user must confirm)
ProjectTypeId = Literal["business_website", "booking_website", "ecommerce", "portfolio", "landing_page", "crm", "other"]


class ProjectTypeOutput(_Strict):
    project_type: ProjectTypeId | None
    quote: str | None


# Agent 4 — Scope Guard
class ScopeFindingOut(_Strict):
    kind: Literal["new", "changed", "contradiction", "excluded"]
    decision_id: str | None
    quote: str = Field(min_length=1, max_length=1000)


class ScopeGuardOutput(_Strict):
    findings: list[ScopeFindingOut]


# BriefReady policy pipeline
class BriefExtraction(_Strict):
    pages_scope: str | None
    features: str | None
    content: str | None
    deadline: str | None
    definition_of_done: str | None
    domain_hosting: str | None
    integrations: str | None
    references: str | None


class PolicyDraftOutput(_Strict):
    message: str = Field(min_length=1, max_length=8000)


class GuardrailClassification(_Strict):
    rule: Literal["credentials", "technology_choice", "repeated_question", "money", "commitments"] | None
    reason: str

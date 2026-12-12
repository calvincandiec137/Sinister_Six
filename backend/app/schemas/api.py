"""Request and response schemas for the public API (appear in OpenAPI at /docs)."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Status = Literal["missing", "unclear", "confirmed", "not_applicable"]
Channel = Literal["whatsapp", "gmail"]


class Req(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Resp(BaseModel):
    model_config = ConfigDict(extra="ignore")


# ------------------------------------------------------------------ shared response pieces

class Flag(Resp):
    kind: str
    text: str
    start: int
    end: int


class DecisionOut(Resp):
    decision_id: str
    kind: Literal["canonical", "template", "custom"]
    source: str
    label: str
    description: str
    category: str
    status: Status
    current_value: str | None
    user_value: str | None
    quote: str | None
    start: int | None
    end: int | None
    source_message_id: int | None
    reason: str
    flags: list[Flag]
    origin: str
    edited: bool
    gate: str
    gate_state: str
    weight: int
    priority: str
    blocking: bool
    applicable: bool
    removed: bool
    suggested_question: str | None
    version: int
    updated_at: str | None
    confirmed_at: str | None


class ReadinessOut(Resp):
    ready_to_quote: bool
    ready_to_build: bool
    blocking_quote_ids: list[str]
    blocking_build_ids: list[str]
    counts: dict[str, int]


class MissingItemOut(Resp):
    requirement_id: str
    label: str
    description: str
    category: str
    status: Status
    priority: Literal["critical", "important", "optional"]
    source: str
    applicable: bool
    blocking: bool
    suggested_question: str | None
    evidence_quote: str | None


class QuestionOut(Resp):
    id: int
    n: int
    text: str
    original_text: str
    closes: list[str]
    options: list[str]
    selected: bool
    edited: bool
    source: str
    score: int
    stale: bool


class RoundOut(Resp):
    id: int
    status: str
    created_at: str
    sent_at: str | None
    questions: list[QuestionOut]


class MessageOut(Resp):
    id: int
    kind: str
    masked_text: str
    raw_text: str
    mask_map: dict[str, str]
    created_at: str


class ProposalOut(Resp):
    id: int
    message_id: int
    decision_id: str
    quote: str | None
    start: int | None
    end: int | None
    proposed_status: str
    reason: str
    question_n: int | None
    state: str
    source: str
    created_at: str


class FindingOut(Resp):
    id: int
    message_id: int
    kind: Literal["new", "changed", "contradiction", "excluded"]
    decision_id: str | None
    quote: str
    start: int
    end: int
    brief_value: str | None
    severity: Literal["high", "medium", "low"]
    hedged: bool
    explanation: str
    source: str
    status: str
    exclusion_id: int | None
    created_at: str
    action_at: str | None


class ExclusionOut(Resp):
    id: int
    text: str
    source: str


class ApprovalOut(Resp):
    id: int
    project_id: int
    draft_id: int | None
    channel: str
    subject: str | None
    tone: str
    final_text: str
    edited: bool
    policy: dict[str, Any]
    status: Literal["pending", "approved", "rejected", "sent_manually", "sent"]
    created_at: str
    decided_at: str | None
    project_name: str | None = None
    client_name: str | None = None
    recipient: str | None = None


class ProjectInfo(Resp):
    id: int
    name: str
    channel: Channel
    thread_subject: str | None
    signature: str | None
    project_type: str | None
    project_type_label: str | None
    suggested_project_type: str | None
    suggested_project_type_label: str | None
    status_label: str
    brief_version: int
    created_at: str
    updated_at: str


class AnalysisInfo(Resp):
    status: str
    mode: str | None
    error: str | None
    injection_suspected: bool
    vague_terms: list[dict[str, Any]]
    verification: dict[str, Any]


class Workspace(Resp):
    project: ProjectInfo
    client: dict[str, Any]
    analysis: AnalysisInfo
    messages: list[MessageOut]
    decisions: list[DecisionOut]
    readiness: ReadinessOut
    missing: list[MissingItemOut]
    question_round: RoundOut | None
    proposals: list[ProposalOut]
    findings: list[FindingOut]
    exclusions: list[ExclusionOut]
    approvals: list[ApprovalOut]


# ------------------------------------------------------------------ requests

class AnalyseRequest(Req):
    project_id: int | None = Field(default=None, description="Retry analysis of an existing project's saved request.")
    gmail_message_id: int | None = Field(default=None, description="Create this brief from a synced Gmail message.")
    client_name: str = Field(default="Client", max_length=120)
    contact_email: str | None = Field(default=None, max_length=255)
    business: str = Field(default="", max_length=120)
    project_name: str | None = Field(default=None, max_length=200)
    channel: Channel = "whatsapp"
    thread_subject: str | None = Field(default=None, max_length=300)
    text: str | None = Field(default=None, description="Original client request (required for a new project).")
    mode: Literal["auto", "rules_only"] = "auto"


class ClarifyRequest(Req):
    project_id: int
    reply_text: str
    mode: Literal["auto", "rules_only"] = "auto"


class ClarifyResponse(Resp):
    message_id: int
    mode: str
    verification: dict[str, Any]
    unanswered: list[str]
    workspace: Workspace


class DraftRequest(Req):
    project_id: int
    channel: Channel | None = None
    question_ids: list[int] | None = None
    use_template: bool = False


class DraftVariant(Resp):
    tone: str
    source: Literal["ai", "template"]
    subject: str | None
    greeting: str
    intro: str
    closing: str
    body: str
    verdict: dict[str, Any]


class DraftResponse(Resp):
    draft_id: int
    mode: Literal["ai", "template"]
    channel: Channel
    subject: str | None
    variants: list[DraftVariant]
    dropped: list[dict[str, Any]]
    ai_error: str | None
    fallback_copy_status: str
    questions: list[dict[str, Any]]
    placeholders: dict[str, str]


class ScopeCheckRequest(Req):
    project_id: int
    text: str


class ScopeCheckResponse(Resp):
    message_id: int
    semantic: dict[str, Any]
    finding_ids: list[int]
    workspace: Workspace


class DecisionUpdate(Req):
    decision_id: str
    status: Status | None = None
    value: str | None = Field(default=None, max_length=2000)
    removed: bool | None = None
    label: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    suggested_question: str | None = Field(default=None, max_length=1000)
    priority: Literal["critical", "important", "optional"] | None = None


class DecisionsPatch(Req):
    updates: list[DecisionUpdate] = Field(min_length=1)


class ProjectPatch(Req):
    name: str | None = Field(default=None, max_length=200)
    channel: Channel | None = None
    thread_subject: str | None = Field(default=None, max_length=300)
    signature: str | None = Field(default=None, max_length=1000)
    contact_email: str | None = Field(default=None, max_length=255)
    project_type: str | None = None
    clear_project_type: bool = False


class RequirementCreate(Req):
    label: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    priority: Literal["critical", "important", "optional"] = "important"
    category: str = Field(default="Custom", max_length=60)
    suggested_question: str | None = Field(default=None, max_length=1000)
    blocking: bool = False


class QuestionEdit(Req):
    id: int
    text: str | None = Field(default=None, max_length=1000)
    selected: bool | None = None


class QuestionsPut(Req):
    questions: list[QuestionEdit] = Field(description="Full ordered list; order defines numbering.")


class CustomQuestion(Req):
    text: str = Field(min_length=3, max_length=1000)


class ProposalsApply(Req):
    proposal_ids: list[int] = Field(min_length=1)


class ApprovalSubmit(Req):
    draft_id: int
    tone: str
    final_text: str = Field(max_length=8000)
    edited: bool = False


class ApprovalDecision(Req):
    action: Literal["approve", "reject", "mark_sent"]


class GmailReplyRequest(Req):
    body: str = Field(min_length=1, max_length=8000)
    request_id: str = Field(min_length=16, max_length=64, description="Client-generated idempotency key for this explicit send click.")


class GmailGoogleApproval(Req):
    choice: Literal["ALLOW_ONCE", "DENY_ONCE"]


class FindingAction(Req):
    action: Literal["ask", "add", "ignore"]
    confirm: bool = False
    decision_id: str | None = None
    value: str | None = Field(default=None, max_length=2000)


class ExclusionCreate(Req):
    text: str = Field(min_length=1, max_length=300)
    source: Literal["user", "suggested_default"] = "user"


class ExclusionPatch(Req):
    text: str = Field(min_length=1, max_length=300)


class BriefOut(Resp):
    summary: str
    project_type: str | None
    version: int
    confirmed: list[dict[str, Any]]
    deliverables: list[dict[str, Any]]
    constraints: list[dict[str, Any]]
    responsibilities: list[dict[str, Any]]
    missing: list[dict[str, Any]]
    exclusions: list[ExclusionOut]
    definition_of_done: str
    markdown: str


class TimelineEvent(Resp):
    id: int
    type: str
    actor: Literal["user", "ai", "system"]
    summary: str
    data: dict[str, Any]
    created_at: str


class ProjectDeleteOut(Resp):
    deleted: bool
    project_id: int


class QuoteRequest(Req):
    quoted_amount: str | None = Field(default=None, max_length=200)
    validity_days: int = Field(default=14, ge=1, le=180)
    payment_terms: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=2000)


class QuoteOut(Resp):
    project_id: int
    project_name: str
    client_name: str
    business: str
    brief_version: int
    ready_to_quote: bool
    generated_at: str
    valid_until: str
    quoted_amount: str
    timeline_target: str
    payment_terms: str
    deliverables: list[dict[str, Any]]
    constraints: list[dict[str, Any]]
    responsibilities: list[dict[str, Any]]
    exclusions: list[ExclusionOut]
    open_items: list[dict[str, Any]]
    definition_of_done: str
    markdown: str
    html: str


class PolicySettingsRequest(Req):
    policy: dict[str, Any]


class PolicyTestRequest(Req):
    channel: Channel
    message: str = Field(min_length=1, max_length=8000)
    policy: dict[str, Any] | None = None
    thread: list[dict[str, str]] = Field(default_factory=list)


class PolicyClient(Req):
    id: str = Field(min_length=1, max_length=120)
    timezone: str = "UTC"
    technical: bool = False


class PolicyThreadItem(Req):
    from_: Literal["client", "freelancer"] = Field(alias="from")
    text: str = Field(max_length=8000)


class PolicyAgentDraftRequest(Req):
    channel: Channel
    client: PolicyClient
    thread: list[PolicyThreadItem]
    messages_sent_today: int = Field(default=0, ge=0)
    followups_sent: int = Field(default=0, ge=0)
    last_client_reply_at: datetime | None = None
    last_outbound_at: datetime | None = None
    now: datetime | None = None


class PolicyAgentDraftResponse(Resp):
    brief: dict[str, str | None]
    completeness: dict[str, int]
    draft: str
    questions_asked: list[str]
    status: Literal[
        "awaiting_approval", "sent", "held_quiet_hours", "held_rate_limit",
        "handed_back", "complete", "needs_approval",
    ]
    send_after: str | None

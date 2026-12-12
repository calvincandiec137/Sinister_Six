"""Draft communication flow: selected questions -> Drafter -> wrapper validation -> deterministic
assembly -> final-message policy check -> preview -> human approval queue -> manual copy.
Nothing is ever sent automatically; approval and transmission are separate actions."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.draft import Wrapper, assemble, fallback_wrapper, final_message_check
from ..errors import AppError
from ..llm.client import LLMRefused, LLMUnavailable, get_provider
from ..llm.draft import propose_wrapper
from ..llm.structured import LLMOutputInvalid
from ..models import Approval, Draft, Message, Project, User
from ..registry.copy import FALLBACK_COPY_STATUS
from .common import audit, decisions_for, latest_round, now, ser_approval
from .policy import get_policy, validate_policy

CLIENT_PLACEHOLDER = "[NAME_1]"


def _signature_lines(project: Project) -> list[str]:
    return [ln.strip() for ln in (project.signature or "").splitlines() if ln.strip()]


def _variant_payload(
    w: Wrapper,
    questions: list[str],
    project: Project,
    channel: str,
    policy: dict,
    thread: list[dict[str, str]],
) -> dict:
    subject = project.thread_subject if channel == "gmail" else None
    a = assemble(w, questions, channel=channel, subject=subject, signature=project.signature)
    verdict = final_message_check(a.body, approved_lines=[w.greeting, w.intro, w.closing, *_signature_lines(project)],
                                  questions=questions, channel=channel, subject=subject, policy=policy, thread=thread)
    return {"tone": a.tone, "source": a.source, "subject": a.subject, "greeting": a.greeting, "intro": a.intro,
            "closing": a.closing, "body": a.body, "verdict": verdict}


def create_draft(db: Session, user: User, project: Project, *, channel: str | None, question_ids: list[int] | None,
                 use_template: bool = False) -> dict:
    rnd = latest_round(db, project)
    if rnd is None:
        raise AppError(400, "NO_QUESTIONS", "There are no clarification questions to send yet.")
    qs = [q for q in rnd.questions if (q.id in question_ids if question_ids is not None else q.selected)]
    qs.sort(key=lambda q: q.position)
    if not qs:
        raise AppError(400, "NO_QUESTIONS_SELECTED", "Select at least one question.")
    texts = [q.text for q in qs]  # inserted verbatim; never given to the model to rewrite
    channel = channel or project.channel
    if channel not in ("gmail", "whatsapp"):
        raise AppError(400, "INVALID_CHANNEL", "Channel must be gmail or whatsapp.")
    policy_row = get_policy(db, user)
    policy, _ = validate_policy(policy_row.policy)
    if not policy["channels"].get(channel, False):
        raise AppError(403, "CHANNEL_DISABLED", f"The {channel} channel is turned off by policy.")
    thread_messages = db.scalars(
        select(Message).where(Message.project_id == project.id).order_by(Message.id)
    ).all()
    thread = [
        {"from": "freelancer" if item.kind == "outbound" else "client", "text": item.masked_text}
        for item in thread_messages
    ]

    labels = {d.key: d.label for d in decisions_for(db, project)}
    topics = sorted({labels.get(k, k) for q in qs for k in q.closes}) or ["project details"]
    wrappers: list[Wrapper] = []
    dropped: list[dict] = []
    mode, ai_error = "template", None
    provider = None if use_template else get_provider()
    if provider is not None:
        try:
            wrappers, dropped = propose_wrapper(
                provider, client_placeholder=CLIENT_PLACEHOLDER, channel=channel, topics=topics, policy=policy,
            )
            mode = "ai" if wrappers else "template"
        except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
            ai_error = str(exc)
    variants = [_variant_payload(w, texts, project, channel, policy, thread) for w in wrappers]
    plain = _variant_payload(fallback_wrapper("plain"), texts, project, channel, policy, thread)
    variants.append(plain)  # the plain template is always available, with or without a model

    d = Draft(project_id=project.id, round_id=rnd.id, channel=channel,
              subject=project.thread_subject if channel == "gmail" else None, mode=mode,
              questions=[{"id": q.id, "text": q.text} for q in qs], variants=variants, dropped=dropped)
    db.add(d)
    db.flush()
    summary = (f"Drafted {len(wrappers)} AI wrapper variant(s) for {len(qs)} question(s)." if mode == "ai"
               else f"Plain template draft for {len(qs)} question(s)" + (" (AI unavailable)." if ai_error else "."))
    audit(db, project, user, "ai" if mode == "ai" else "system", "draft_generated", summary,
          {"draft_id": d.id, "dropped": dropped, "ai_error": ai_error, "channel": channel})
    first = project.client.name.split()[0] if project.client.name else ""
    return {"draft_id": d.id, "mode": mode, "channel": channel, "subject": d.subject, "variants": variants,
            "dropped": dropped, "ai_error": ai_error, "fallback_copy_status": FALLBACK_COPY_STATUS,
            "questions": d.questions, "placeholders": {CLIENT_PLACEHOLDER: first} if first else {}}


def submit_for_approval(db: Session, user: User, project: Project, *, draft_id: int, tone: str, final_text: str,
                        edited: bool) -> dict:
    d = db.get(Draft, draft_id)
    if d is None or d.project_id != project.id:
        raise AppError(404, "NOT_FOUND", "Draft not found.")
    variant = next((v for v in d.variants if v["tone"] == tone), None)
    if variant is None:
        raise AppError(400, "INVALID_TONE", "That variant does not exist on this draft.")
    text = (final_text or "").strip()
    if not text:
        raise AppError(400, "EMPTY_INPUT", "The message is empty.")
    questions = [q["text"] for q in d.questions]
    policy_row = get_policy(db, user)
    policy, _ = validate_policy(policy_row.policy)
    thread_messages = db.scalars(
        select(Message).where(Message.project_id == project.id).order_by(Message.id)
    ).all()
    thread = [
        {"from": "freelancer" if item.kind == "outbound" else "client", "text": item.masked_text}
        for item in thread_messages
    ]
    verdict = final_message_check(text, approved_lines=[variant["greeting"], variant["intro"], variant["closing"], *_signature_lines(project)],
                                  questions=questions, channel=d.channel, subject=d.subject, policy=policy, thread=thread)
    is_edited = edited or text != variant["body"].strip()
    if not verdict["allowed"]:
        raise AppError(422, "POLICY_BLOCKED", "The message breaks a policy rule. Fix it before sending for approval.",
                       details=verdict)
    a = Approval(project_id=project.id, draft_id=d.id, channel=d.channel, subject=d.subject, tone=tone,
                 final_text=text, edited=is_edited, policy=verdict, status="pending", created_by=user.id)
    db.add(a)
    db.flush()
    audit(db, project, user, "user", "approval_requested",
          f"Draft ({tone}{', edited by you' if is_edited else ''}) sent to the approval queue.", {"approval_id": a.id})
    return ser_approval(a, project)


def decide_approval(db: Session, user: User, approval: Approval, project: Project, action: str) -> dict:
    if action == "approve":
        if approval.status != "pending":
            raise AppError(409, "INVALID_STATE", f"Approval is already {approval.status}.")
        approval.status = "approved"
        audit(db, project, user, "user", "approval_approved", "Message approved. Copy it and send it yourself.", {"approval_id": approval.id})
    elif action == "reject":
        if approval.status != "pending":
            raise AppError(409, "INVALID_STATE", f"Approval is already {approval.status}.")
        approval.status = "rejected"
        audit(db, project, user, "user", "approval_rejected", "Message rejected.", {"approval_id": approval.id})
    elif action == "mark_sent":
        # Separate, explicit, human action. BriefReady itself never transmits anything.
        if approval.status != "approved":
            raise AppError(409, "INVALID_STATE", "Only approved messages can be marked as sent.")
        approval.status = "sent_manually"
        db.add(Message(project_id=project.id, kind="outbound", raw_text=approval.final_text,
                       masked_text=approval.final_text, mask_map={}))
        d = db.get(Draft, approval.draft_id) if approval.draft_id else None
        if d is not None and d.round_id:
            from ..models import QuestionRound
            rnd = db.get(QuestionRound, d.round_id)
            if rnd is not None and rnd.status == "draft":
                rnd.status, rnd.sent_at = "sent", now()
        audit(db, project, user, "user", "message_sent_manually", f"You marked the approved {approval.channel} message as sent.",
              {"approval_id": approval.id})
    else:
        raise AppError(400, "INVALID_ACTION", "Action must be approve, reject or mark_sent.")
    approval.decided_by, approval.decided_at = user.id, now()
    return ser_approval(approval, project)


def outbound_messages(db: Session, project: Project) -> list[Message]:
    return list(db.scalars(select(Message).where(Message.project_id == project.id, Message.kind == "outbound")).all())

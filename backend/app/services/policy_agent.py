"""Policy-controlled question selection, drafting, scheduling and audit logging."""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.policy import QUESTION_PRIORITY, checkMessage
from ..errors import AppError
from ..llm.client import LLMRefused, LLMUnavailable, get_provider
from ..llm.policy_agent import BRIEF_FIELDS, draft_questions, extract_brief
from ..llm.structured import LLMOutputInvalid
from ..models import PolicyAgentLog, PolicySettings, User, utcnow
from .policy import get_policy, validate_policy

def select_questions(brief: dict[str, str | None], policy: dict[str, Any]) -> list[str]:
    selected = []
    bank = policy["question_bank"]
    for field in QUESTION_PRIORITY:
        mode = bank[field]
        if mode == "never" or brief.get(field) is not None:
            continue
        if mode == "always" or (mode == "if_missing" and brief.get(field) is None):
            selected.append(field)
    return selected[:policy["limits"]["questions_per_message"]]


def quiet_hours_end(
    now: datetime,
    *,
    start: str,
    end: str,
    timezone_name: str,
    client_timezone: str,
) -> datetime | None:
    zone_name = client_timezone if timezone_name == "client" else timezone_name
    if zone_name.upper() in {"UTC", "ETC/UTC", "Z"}:
        zone: ZoneInfo | timezone = timezone.utc
    else:
        try:
            zone = ZoneInfo(zone_name)
        except ZoneInfoNotFoundError as exc:
            raise AppError(400, "INVALID_TIMEZONE", f"Unknown timezone: {zone_name}.") from exc
    local_now = (now if now.tzinfo else now.replace(tzinfo=timezone.utc)).astimezone(zone)
    start_time = time.fromisoformat(start)
    end_time = time.fromisoformat(end)
    if start_time == end_time:
        return None
    current_time = local_now.timetz().replace(tzinfo=None)
    overnight = start_time > end_time
    inside = (current_time >= start_time or current_time < end_time) if overnight else (
        start_time <= current_time < end_time
    )
    if not inside:
        return None
    end_date = local_now.date()
    if overnight and current_time >= start_time:
        end_date += timedelta(days=1)
    local_end = datetime.combine(end_date, end_time, tzinfo=zone)
    return local_end.astimezone(timezone.utc)


def _blank_brief() -> dict[str, str | None]:
    return {field: None for field in BRIEF_FIELDS}


def _completion(brief: dict[str, str | None]) -> dict[str, int]:
    return {"filled": sum(value is not None for value in brief.values()), "total": len(BRIEF_FIELDS)}


def _latest_brief(db: Session, owner_id: int, client_id: str) -> dict[str, str | None]:
    previous = db.scalar(
        select(PolicyAgentLog).where(
            PolicyAgentLog.owner_id == owner_id, PolicyAgentLog.client_id == client_id,
        ).order_by(PolicyAgentLog.id.desc()).limit(1)
    )
    if previous is not None:
        brief = previous.details.get("brief")
        if isinstance(brief, dict):
            return {field: brief.get(field) for field in BRIEF_FIELDS}
    return _blank_brief()


def _record(
    db: Session,
    user: User,
    policy_row: PolicySettings,
    *,
    client_id: str,
    channel: str,
    brief: dict[str, str | None],
    draft: str,
    verdict: dict[str, Any],
    status: str,
    send_after: datetime | None,
    followups_sent: int,
    suggested_rewrite: str | None = None,
) -> None:
    db.add(PolicyAgentLog(
        owner_id=user.id,
        client_id=client_id,
        channel=channel,
        policy_version=policy_row.version,
        draft=draft,
        verdict=verdict["verdict"],
        rule=verdict["rule"],
        status=status,
        send_after=send_after,
        followups_sent=followups_sent,
        details={"brief": brief, "suggested_rewrite": suggested_rewrite},
    ))


def _response(
    brief: dict[str, str | None],
    draft: str,
    questions: list[str],
    status: str,
    send_after: datetime | None,
) -> dict[str, Any]:
    return {
        "brief": brief,
        "completeness": _completion(brief),
        "draft": draft,
        "questions_asked": questions,
        "status": status,
        "send_after": send_after.isoformat() if send_after is not None else None,
    }


def run_policy_agent(
    db: Session,
    user: User,
    *,
    channel: str,
    client: dict[str, Any],
    thread: list[dict[str, str]],
    messages_sent_today: int,
    followups_sent: int,
    last_client_reply_at: datetime | None = None,
    last_outbound_at: datetime | None = None,
    run_at: datetime | None = None,
    sender: Callable[[str, str, str], None] | None = None,
) -> dict[str, Any]:
    policy_row = get_policy(db, user)
    policy, _ = validate_policy(policy_row.policy)
    now = run_at or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    if not policy["channels"].get(channel, False):
        raise AppError(403, "CHANNEL_DISABLED", f"The {channel} channel is turned off by policy.")
    if messages_sent_today >= policy_row.legacy_daily_cap:
        brief = _latest_brief(db, user.id, client["id"])
        response = _response(brief, "", [], "held_rate_limit", None)
        _record(db, user, policy_row, client_id=client["id"], channel=channel, brief=brief,
                draft="", verdict={"verdict": "pass", "rule": None}, status=response["status"],
                send_after=None, followups_sent=followups_sent)
        return response

    if followups_sent >= policy["limits"]["followups_before_handback"]:
        brief = _latest_brief(db, user.id, client["id"])
        response = _response(brief, "", [], "handed_back", None)
        _record(db, user, policy_row, client_id=client["id"], channel=channel, brief=brief,
                draft="", verdict={"verdict": "pass", "rule": None}, status=response["status"],
                send_after=None, followups_sent=followups_sent)
        return response

    if last_outbound_at is not None:
        last_outbound = last_outbound_at
        if last_outbound.tzinfo is None:
            last_outbound = last_outbound.replace(tzinfo=timezone.utc)
        last_reply = last_client_reply_at
        if last_reply is not None and last_reply.tzinfo is None:
            last_reply = last_reply.replace(tzinfo=timezone.utc)
        no_reply_since_outbound = last_reply is None or last_reply < last_outbound
        if no_reply_since_outbound and now - last_outbound.astimezone(timezone.utc) >= timedelta(hours=24):
            brief = _latest_brief(db, user.id, client["id"])
            draft = policy["templates"]["t_follow"]
            quiet = policy["limits"]["quiet_hours"]
            follow_send = quiet_hours_end(
                now, start=quiet["start"], end=quiet["end"], timezone_name=quiet["timezone"],
                client_timezone=client.get("timezone", "UTC"),
            )
            follow_verdict = checkMessage(draft, policy, {"thread": thread})
            next_followups = followups_sent
            if follow_verdict["verdict"] != "pass":
                status = "needs_approval"
            elif follow_send is not None:
                status = "held_quiet_hours"
            elif policy["autonomy"] == "auto_send_safe" and sender is not None:
                sender(channel, client["id"], draft)
                next_followups += 1
                status = (
                    "handed_back"
                    if next_followups >= policy["limits"]["followups_before_handback"]
                    else "sent"
                )
            else:
                status = "awaiting_approval"
            response = _response(brief, draft, [], status, follow_send)
            _record(db, user, policy_row, client_id=client["id"], channel=channel, brief=brief,
                    draft=draft, verdict=follow_verdict, status=status,
                    send_after=follow_send, followups_sent=next_followups,
                    suggested_rewrite=follow_verdict["suggested_rewrite"])
            return response

    provider = get_provider()
    if provider is None:
        raise AppError(503, "AI_UNAVAILABLE", "The policy agent needs an available LLM to extract the brief and draft questions.")
    thread_items = list(thread)
    try:
        brief = extract_brief(provider, thread_items)
        questions = select_questions(brief, policy)
        if not questions:
            draft = policy["templates"]["t_thanks"]
            response = _response(brief, draft, [], "complete", None)
            _record(db, user, policy_row, client_id=client["id"], channel=channel, brief=brief,
                    draft=draft, verdict={"verdict": "pass", "rule": None}, status="complete",
                    send_after=None, followups_sent=followups_sent)
            return response

        draft = draft_questions(
            provider, fields=questions, n=len(questions), brief=brief,
            thread=thread_items, client_technical=bool(client.get("technical", False)),
            policy=policy, channel=channel,
        )
        context = {"thread": thread_items}
        verdict = checkMessage(draft, policy, context)
        if verdict["verdict"] == "blocked":
            draft = draft_questions(
                provider, fields=questions, n=len(questions), brief=brief,
                thread=thread_items + [{"from": "system", "text": f"Regenerate to fix this policy issue: {verdict['reason']}"}],
                client_technical=bool(client.get("technical", False)),
                policy=policy, channel=channel,
            )
            retry_verdict = checkMessage(draft, policy, context)
            if retry_verdict["verdict"] == "blocked":
                verdict = retry_verdict
                status = "needs_approval"
                suggested_rewrite = verdict["suggested_rewrite"]
            else:
                verdict = retry_verdict
                suggested_rewrite = None
                status = "awaiting_approval"
        else:
            suggested_rewrite = None
            status = "awaiting_approval"
    except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
        raise AppError(503, "AI_UNAVAILABLE", f"The policy agent could not complete its LLM step: {exc}") from exc

    quiet = policy["limits"]["quiet_hours"]
    send_after = quiet_hours_end(
        now, start=quiet["start"], end=quiet["end"], timezone_name=quiet["timezone"],
        client_timezone=client.get("timezone", "UTC"),
    )
    if status != "needs_approval":
        if verdict["verdict"] == "needs_approval":
            status = "needs_approval"
            suggested_rewrite = verdict["suggested_rewrite"]
        elif policy["autonomy"] == "auto_send_safe" and verdict["verdict"] == "pass":
            if send_after is not None:
                status = "held_quiet_hours"
            elif sender is not None:
                sender(channel, client["id"], draft)
                status = "sent"
            else:
                # Do not represent a draft as transmitted when this deployment has no channel adapter.
                status = "awaiting_approval"

    if send_after is not None and status not in {"needs_approval", "complete", "handed_back"}:
        status = "held_quiet_hours"

    response = _response(brief, draft, questions, status, send_after)
    _record(db, user, policy_row, client_id=client["id"], channel=channel, brief=brief, draft=draft,
            verdict=verdict, status=status, send_after=send_after, followups_sent=followups_sent,
            suggested_rewrite=suggested_rewrite)
    return response

"""Persistence, validation, migration and history for the account policy."""
from __future__ import annotations

import copy
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.policy import DEFAULT_POLICY, migrate_v3_policy
from ..errors import AppError, not_found
from ..models import PolicySettings, PolicyVersion, Project, User, utcnow
from .common import regenerate_questions

_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
_QUESTION_FIELDS = tuple(DEFAULT_POLICY["question_bank"])


def validate_policy(data: dict[str, Any]) -> tuple[dict[str, Any], int | None]:
    """Validate v4, or translate the legacy v3 browser payload at the API boundary."""
    if not isinstance(data, dict):
        raise AppError(400, "INVALID_POLICY", "Policy must be a JSON object.")
    old_daily_cap = data.get("max_messages_per_client_per_day")
    if "actions" in data or "block" in data or "rules" not in data or "question_bank" not in data:
        converted = migrate_v3_policy(data)
        try:
            old_daily_cap = max(1, int(old_daily_cap)) if old_daily_cap is not None else None
        except (TypeError, ValueError):
            raise AppError(400, "INVALID_POLICY", "max_messages_per_client_per_day must be a positive integer.")
        data = converted

    policy = copy.deepcopy(DEFAULT_POLICY)
    if set(data) != {"version", "autonomy", "rules", "question_bank", "limits", "channels", "templates"}:
        raise AppError(400, "INVALID_POLICY", "Policy must contain exactly the required v4 fields.")
    try:
        policy["autonomy"] = data["autonomy"]
        policy["rules"] = dict(data["rules"])
        policy["question_bank"] = dict(data["question_bank"])
        policy["limits"] = dict(data["limits"])
        policy["limits"]["quiet_hours"] = dict(data["limits"]["quiet_hours"])
        policy["channels"] = dict(data["channels"])
        policy["templates"] = dict(data["templates"])
    except (KeyError, TypeError, ValueError):
        raise AppError(400, "INVALID_POLICY", "Policy is missing a required v4 field.")

    if not isinstance(policy["autonomy"], str) or policy["autonomy"] not in {
        "suggest_only", "send_after_approval", "auto_send_safe",
    }:
        raise AppError(400, "INVALID_POLICY", "autonomy must be suggest_only, send_after_approval, or auto_send_safe.")
    if set(policy["rules"]) != {"money", "commitments", "non_question"}:
        raise AppError(400, "INVALID_POLICY", "rules must contain money, commitments, and non_question only.")
    for rule in ("money", "commitments"):
        value = policy["rules"].get(rule)
        if value == "allow":
            raise AppError(400, "INVALID_POLICY", f"rules.{rule} cannot be allow.")
        if not isinstance(value, str) or value not in {"block", "send_to_me"}:
            raise AppError(400, "INVALID_POLICY", f"rules.{rule} must be block or send_to_me.")
    non_question = policy["rules"].get("non_question")
    if not isinstance(non_question, str) or non_question not in {"block", "send_to_me", "allow"}:
        raise AppError(400, "INVALID_POLICY", "rules.non_question must be block, send_to_me, or allow.")

    if set(policy["question_bank"]) != set(_QUESTION_FIELDS):
        raise AppError(400, "INVALID_POLICY", "question_bank must contain all nine supported fields.")
    for field, mode in policy["question_bank"].items():
        if not isinstance(mode, str) or mode not in {"always", "if_missing", "never"}:
            raise AppError(400, "INVALID_POLICY", f"question_bank.{field} must be always, if_missing, or never.")

    limits = policy["limits"]
    if set(limits) != {"questions_per_message", "followups_before_handback", "quiet_hours"}:
        raise AppError(400, "INVALID_POLICY", "limits must contain questions_per_message, followups_before_handback, and quiet_hours.")
    for name in ("questions_per_message", "followups_before_handback"):
        if isinstance(limits.get(name), bool) or not isinstance(limits.get(name), int):
            raise AppError(400, "INVALID_POLICY", f"limits.{name} must be an integer.")
    if not 1 <= limits["questions_per_message"] <= 5:
        raise AppError(400, "INVALID_POLICY", "limits.questions_per_message must be between 1 and 5.")
    if limits["followups_before_handback"] < 0:
        raise AppError(400, "INVALID_POLICY", "limits.followups_before_handback cannot be negative.")
    quiet = limits["quiet_hours"]
    if set(quiet) != {"start", "end", "timezone"}:
        raise AppError(400, "INVALID_POLICY", "limits.quiet_hours must contain start, end, and timezone.")
    if not _TIME_RE.fullmatch(str(quiet.get("start", ""))) or not _TIME_RE.fullmatch(str(quiet.get("end", ""))):
        raise AppError(400, "INVALID_POLICY", "limits.quiet_hours start and end must use HH:MM.")
    if not isinstance(quiet.get("timezone"), str) or not quiet["timezone"]:
        raise AppError(400, "INVALID_POLICY", "limits.quiet_hours.timezone must be a timezone or 'client'.")

    if set(policy["channels"]) != {"gmail", "whatsapp"}:
        raise AppError(400, "INVALID_POLICY", "channels must contain gmail and whatsapp only.")
    for channel in ("gmail", "whatsapp"):
        if not isinstance(policy["channels"].get(channel), bool):
            raise AppError(400, "INVALID_POLICY", f"channels.{channel} must be a boolean.")
    if set(policy["templates"]) != {"t_follow", "t_thanks"}:
        raise AppError(400, "INVALID_POLICY", "templates must contain t_follow and t_thanks only.")
    for key in ("t_follow", "t_thanks"):
        if not isinstance(policy["templates"].get(key), str):
            raise AppError(400, "INVALID_POLICY", f"templates.{key} must be a string.")
    policy["version"] = 4
    return policy, old_daily_cap


def _summary(previous: dict[str, Any], current: dict[str, Any]) -> str:
    changes: list[str] = []
    for key in ("autonomy",):
        if previous.get(key) != current.get(key):
            changes.append(f"{key} {previous.get(key)} -> {current.get(key)}")
    for section in ("rules", "question_bank", "channels", "templates"):
        before, after = previous.get(section, {}), current.get(section, {})
        for key in sorted(set(before) | set(after)):
            if before.get(key) != after.get(key):
                changes.append(f"{section}.{key} {before.get(key)} -> {after.get(key)}")
    for key in ("questions_per_message", "followups_before_handback"):
        before = previous.get("limits", {}).get(key)
        after = current.get("limits", {}).get(key)
        if before != after:
            changes.append(f"{key} {before} -> {after}")
    before_quiet = previous.get("limits", {}).get("quiet_hours", {})
    after_quiet = current.get("limits", {}).get("quiet_hours", {})
    for key in ("start", "end", "timezone"):
        if before_quiet.get(key) != after_quiet.get(key):
            changes.append(f"quiet_hours.{key} {before_quiet.get(key)} -> {after_quiet.get(key)}")
    return ", ".join(changes) or "Updated settings"


def get_policy(db: Session, user: User) -> PolicySettings:
    row = db.scalar(select(PolicySettings).where(PolicySettings.owner_id == user.id))
    if row is None:
        row = PolicySettings(owner_id=user.id, version=4, policy=copy.deepcopy(DEFAULT_POLICY), legacy_daily_cap=3)
        db.add(row)
        db.flush()
        db.add(PolicyVersion(owner_id=user.id, version=4, policy=copy.deepcopy(DEFAULT_POLICY),
                            legacy_daily_cap=3, summary="Created"))
        db.flush()
    return row


def save_policy(db: Session, user: User, incoming: dict[str, Any]) -> PolicySettings:
    legacy_version = incoming.get("version") if isinstance(incoming, dict) else None
    legacy_snapshot = copy.deepcopy(incoming) if legacy_version in {1, 2, 3} else None
    policy, legacy_cap = validate_policy(incoming)
    current = get_policy(db, user)
    if legacy_snapshot is not None and db.scalar(select(PolicyVersion).where(
        PolicyVersion.owner_id == user.id, PolicyVersion.version == legacy_version,
    )) is None:
        db.add(PolicyVersion(
            owner_id=user.id,
            version=legacy_version,
            policy=legacy_snapshot,
            legacy_daily_cap=max(1, int(legacy_snapshot.get("max_messages_per_client_per_day", 3))),
            summary=f"Imported legacy policy v{legacy_version}",
        ))
    prior = copy.deepcopy(current.policy)
    next_version = current.version + 1
    policy["version"] = next_version
    current.version = next_version
    current.policy = policy
    if legacy_cap is not None:
        current.legacy_daily_cap = legacy_cap
    current.updated_at = utcnow()
    db.add(PolicyVersion(
        owner_id=user.id, version=next_version, policy=copy.deepcopy(policy),
        legacy_daily_cap=current.legacy_daily_cap, summary=_summary(prior, policy),
    ))
    db.flush()
    _refresh_project_draft_rounds(db, user)
    return current


def _refresh_project_draft_rounds(db: Session, user: User) -> None:
    for project in db.scalars(select(Project).where(Project.owner_id == user.id)).all():
        regenerate_questions(db, project, force=False)


def import_legacy_history(db: Session, user: User, versions: list[dict[str, Any]]) -> list[int]:
    imported: list[int] = []
    for item in versions:
        version = item.get("version")
        snapshot = item.get("policy")
        if version not in {1, 2, 3} or not isinstance(snapshot, dict):
            raise AppError(400, "INVALID_POLICY_HISTORY", "History entries must contain a v1-v3 version and policy object.")
        snapshot = {**snapshot, "version": version}
        validate_policy(snapshot)
        exists = db.scalar(select(PolicyVersion).where(
            PolicyVersion.owner_id == user.id, PolicyVersion.version == version,
        ))
        if exists is None:
            try:
                daily_cap = max(1, int(snapshot.get("max_messages_per_client_per_day", 3)))
            except (TypeError, ValueError):
                raise AppError(400, "INVALID_POLICY_HISTORY", "Legacy daily message cap must be an integer.")
            db.add(PolicyVersion(
                owner_id=user.id, version=version, policy=copy.deepcopy(snapshot), legacy_daily_cap=daily_cap,
                summary=str(item.get("summary") or f"Imported legacy policy v{version}"),
            ))
            imported.append(version)
    db.flush()
    return imported


def policy_history(db: Session, user: User) -> list[PolicyVersion]:
    get_policy(db, user)
    return list(db.scalars(
        select(PolicyVersion).where(PolicyVersion.owner_id == user.id).order_by(PolicyVersion.version.desc())
    ).all())


def restore_policy(db: Session, user: User, version: int) -> PolicySettings:
    source = db.scalar(select(PolicyVersion).where(
        PolicyVersion.owner_id == user.id, PolicyVersion.version == version,
    ))
    if source is None:
        raise not_found("Policy version")
    row = get_policy(db, user)
    restored = copy.deepcopy(source.policy)
    restored["version"] = 4
    restored, _ = validate_policy(restored)
    restored["version"] = row.version + 1
    row.version = restored["version"]
    row.policy = restored
    row.legacy_daily_cap = source.legacy_daily_cap
    row.updated_at = utcnow()
    db.add(PolicyVersion(
        owner_id=user.id, version=row.version, policy=copy.deepcopy(restored),
        legacy_daily_cap=row.legacy_daily_cap, summary=f"Restored policy v{version}",
    ))
    db.flush()
    _refresh_project_draft_rounds(db, user)
    return row

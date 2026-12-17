"""Proposal Builder service: brief approval, feature confirmation, generation, editing and export.

Rules (enforced here, not in the UI):
* Proposals are generated only while the latest brief approval matches the current brief fingerprint,
  and only from a feature checklist confirmed against that same fingerprint.
* Only confirmed decisions can be cited as a source; unclear and missing ones are never scope.
* Totals are always recomputed from saved tasks; nothing the client sends is trusted.
* Regeneration keeps manual/edited tasks and never recreates tasks the user deleted, unless the user
  explicitly asks to replace their customisations.
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.missing import compute_readiness
from ..errors import AppError, not_found
from ..models import BriefApproval, Exclusion, Project, Proposal, ProposalTask, User
from ..proposal import engine, rules
from .common import audit, decisions_for, display_value, now

MAX_HOURS = Decimal("10000")


# ------------------------------------------------------------------ brief state

def brief_items(db: Session, project: Project) -> list[dict[str, Any]]:
    return [{"key": d.key, "kind": d.kind, "label": d.label, "status": d.status, "value": display_value(d),
             "quote": d.quote, "applicable": d.applicable}
            for d in decisions_for(db, project) if not d.removed]


def current_brief(db: Session, project: Project) -> dict[str, Any]:
    ds = [d for d in decisions_for(db, project) if not d.removed]
    items = brief_items(db, project)
    excl = [e.text for e in db.scalars(select(Exclusion).where(Exclusion.project_id == project.id,
                                                              Exclusion.deleted.is_(False))).all()]
    data = engine.brief_data(items, excl, project.project_type)
    readiness = compute_readiness(ds)
    labels = {d.key: d.label for d in ds}
    return {"items": items, "exclusions": excl, "data": data, "fingerprint": engine.fingerprint(data),
            "ready_to_quote": readiness.ready_to_quote,
            "blockers": [labels.get(k, k) for k in readiness.blocking_quote_ids]}


def latest_approval(db: Session, project: Project) -> BriefApproval | None:
    return db.scalars(select(BriefApproval).where(BriefApproval.project_id == project.id)
                      .order_by(BriefApproval.id.desc()).limit(1)).first()


def get_proposal(db: Session, project: Project) -> Proposal | None:
    return db.scalars(select(Proposal).where(Proposal.project_id == project.id)).first()


def ensure_proposal(db: Session, project: Project) -> Proposal:
    p = get_proposal(db, project)
    if p is None:
        p = Proposal(project_id=project.id, hours_per_day=rules.DEFAULT_HOURS_PER_DAY, workdays=list(rules.DEFAULT_WORKDAYS),
                     confirmed_features={}, components=[], component_renames={}, custom_components=[], suppressed_keys=[],
                     revision=0)
        db.add(p)
        db.flush()
    return p


def _approval_status(appr: BriefApproval | None, fp: str) -> str:
    if appr is None:
        return "none"
    return "approved" if appr.fingerprint == fp else "stale"


def _require_approved(db: Session, project: Project, brief: dict[str, Any]) -> BriefApproval:
    appr = latest_approval(db, project)
    status = _approval_status(appr, brief["fingerprint"])
    if status == "none":
        raise AppError(409, "BRIEF_NOT_APPROVED", "Approve the brief before building a proposal.")
    if status == "stale":
        raise AppError(409, "BRIEF_NOT_APPROVED",
                       "The brief changed after it was approved. Review the changes and approve it again.",
                       details={"changes": engine.diff(appr.snapshot, brief["data"])})
    return appr  # type: ignore[return-value]


# ------------------------------------------------------------------ serialisation

def _d(v: Decimal | None) -> str | None:
    return None if v is None else format(v, "f")


def _source_text(t: ProposalTask) -> str:
    if t.source_kind == "manual":
        return "Added manually"
    if t.source_kind == "supporting":
        return "Supporting task"
    return f"From {t.source_label}" if t.source_label else "From the brief"


def _component_order(p: Proposal) -> list[str]:
    order = list(p.components or [])
    for t in p.tasks:
        if t.component not in order:
            order.append(t.component)
    used = {t.component for t in p.tasks} | set(p.custom_components or [])
    return [c for c in order if c in used]


def serialise_proposal(p: Proposal) -> dict[str, Any]:
    order = _component_order(p)
    tasks = [{"component": t.component, "hours": t.hours} for t in p.tasks]
    tot = engine.totals(tasks, p.hourly_rate, order)
    by_comp: dict[str, list[dict[str, Any]]] = {c: [] for c in order}
    for t in sorted(p.tasks, key=lambda t: t.position):
        by_comp.setdefault(t.component, []).append({
            "id": t.id, "key": t.key, "name": t.name, "component": t.component, "source_kind": t.source_kind,
            "source_text": _source_text(t),
            "source": ({"decision_id": t.source_decision_id, "label": t.source_label, "quote": t.source_quote}
                       if t.source_decision_id else None),
            "base_hours": _d(t.base_hours), "complexity": t.complexity, "quantity": t.quantity,
            "hours": _d(t.hours), "cost": _d(engine.task_cost(t.hours, p.hourly_rate)),
            "is_manually_edited": t.is_manually_edited,
        })
    comps = [{"name": c["component"], "hours": _d(c["hours"]), "cost": _d(c["cost"]), "custom": c["component"] in (p.custom_components or []),
              "tasks": by_comp.get(c["component"], [])} for c in tot["components"]]
    return {
        "generated": p.generated_at is not None, "revision": p.revision,
        "generated_at": p.generated_at.isoformat() if p.generated_at else None, "brief_version": p.brief_version,
        "fingerprint": p.fingerprint, "components": comps, "total_hours": _d(tot["total_hours"]), "total": _d(tot["total"]),
        "has_customisations": any(t.is_manually_edited for t in p.tasks) or bool(p.suppressed_keys)
                              or bool(p.custom_components) or bool(p.component_renames),
    }


def _settings(p: Proposal | None) -> dict[str, Any]:
    if p is None:
        return {"hourly_rate": None, "hours_per_day": _d(rules.DEFAULT_HOURS_PER_DAY), "workdays": list(rules.DEFAULT_WORKDAYS),
                "start_date": None, "deadline_date": None}
    return {"hourly_rate": _d(p.hourly_rate), "hours_per_day": _d(p.hours_per_day), "workdays": p.workdays,
            "start_date": p.start_date.isoformat() if p.start_date else None,
            "deadline_date": p.deadline_date.isoformat() if p.deadline_date else None}


def proposal_state(db: Session, project: Project) -> dict[str, Any]:
    brief = current_brief(db, project)
    appr = latest_approval(db, project)
    appr_status = _approval_status(appr, brief["fingerprint"])
    p = get_proposal(db, project)
    cf = (p.confirmed_features if p else None) or {}
    if not cf.get("items"):
        feat_status = "none"
    elif cf.get("fingerprint") != brief["fingerprint"]:
        feat_status = "stale"
    else:
        feat_status = "confirmed"

    blocked: list[str] = []
    if project.analysis_status != "done":
        blocked.append("The client's request has not been analysed yet.")
    if not brief["ready_to_quote"]:
        blocked.append("The brief is not ready to quote. Still open: " + ", ".join(brief["blockers"]) + ".")
    if appr_status == "none":
        blocked.append("The brief has not been approved.")
    elif appr_status == "stale":
        blocked.append("The brief changed after it was approved. Approve it again.")
    if feat_status == "none":
        blocked.append("Confirm the feature checklist.")
    elif feat_status == "stale":
        blocked.append("The brief changed since the features were confirmed. Confirm them again.")

    by_key = {d["key"]: d for d in brief["items"]}
    deadline_dec = by_key.get("deadline")
    today = date.today()
    suggested = engine.parse_deadline(deadline_dec["value"], today) if deadline_dec and deadline_dec["status"] == "confirmed" else None
    serial = serialise_proposal(p) if p and p.generated_at else None
    changes = engine.diff(p.snapshot, brief["data"]) if p and p.snapshot else []
    deadline = (engine.deadline_check(Decimal(serial["total_hours"]), p.start_date or today, p.deadline_date,
                                      p.hours_per_day, p.workdays) if serial and p else
                {"status": "no_deadline", "fits": None, "message": "Generate the work breakdown to check the schedule."})
    if serial and p and p.deadline_date and not p.start_date:
        deadline["message"] += " (Start date assumed to be today.)"
    return {
        "brief": {
            "version": project.brief_version, "fingerprint": brief["fingerprint"],
            "ready_to_quote": brief["ready_to_quote"], "blockers": brief["blockers"],
            "approval": {"status": appr_status, "approved_at": appr.approved_at.isoformat() if appr else None,
                         "brief_version": appr.brief_version if appr else None,
                         "changes": engine.diff(appr.snapshot, brief["data"]) if appr and appr_status == "stale" else []},
            "can_approve": project.analysis_status == "done" and brief["ready_to_quote"] and appr_status != "approved",
            "confirmed_scope": [{"decision_id": d["key"], "label": d["label"], "value": d["value"], "quote": d["quote"]}
                                for d in brief["items"] if d["status"] == "confirmed"],
            "constraints": [{"decision_id": d["key"], "label": d["label"], "status": d["status"], "value": d["value"]}
                            for k in rules.CONSTRAINT_DECISIONS if (d := by_key.get(k))],
            "exclusions": brief["exclusions"],
        },
        "blocked_reasons": blocked,
        "suggestions": [s.as_dict() for s in engine.suggest_features(brief["items"])],
        "open_questions": engine.open_questions(brief["items"]),
        "features": {"status": feat_status, "items": cf.get("items", []), "confirmed_at": cf.get("confirmed_at")},
        "settings": _settings(p),
        "deadline_suggestion": {"date": suggested.isoformat() if suggested else None,
                                "text": deadline_dec["value"] if deadline_dec else None},
        "proposal": serial,
        "deadline": {k: (_d(v) if isinstance(v, Decimal) else v) for k, v in deadline.items()},
        "brief_changed": bool(changes), "changes": changes,
    }


# ------------------------------------------------------------------ actions

def approve_brief(db: Session, user: User, project: Project) -> None:
    if project.analysis_status != "done":
        raise AppError(409, "NOT_ANALYSED", "Analyse the original request first.")
    brief = current_brief(db, project)
    if not brief["ready_to_quote"]:
        raise AppError(409, "NOT_READY", "The brief is not ready to quote yet.", details={"blockers": brief["blockers"]})
    appr = latest_approval(db, project)
    if appr and appr.fingerprint == brief["fingerprint"]:
        return  # already approved at this exact state
    db.add(BriefApproval(project_id=project.id, brief_version=project.brief_version, fingerprint=brief["fingerprint"],
                         snapshot=brief["data"], approved_by=user.id, approved_at=now()))
    audit(db, project, user, "user", "brief_approved", f"Brief v{project.brief_version} approved for a proposal")


def _dec(v: Any, field: str, *, minimum: Decimal = Decimal("0"), maximum: Decimal = MAX_HOURS, allow_zero: bool = False) -> Decimal:
    try:
        d = Decimal(str(v))
    except (InvalidOperation, ValueError):
        raise AppError(422, "INVALID_NUMBER", f"{field} must be a number.")
    if not d.is_finite() or d < minimum or d > maximum or (d == 0 and not allow_zero):
        raise AppError(422, "INVALID_NUMBER", f"{field} is out of range.")
    return d


def confirm_features(db: Session, user: User, project: Project, items: list[dict[str, Any]]) -> None:
    brief = current_brief(db, project)
    _require_approved(db, project, brief)
    confirmed = {d["key"]: d for d in brief["items"] if d["status"] == "confirmed" and d.get("applicable", True)}
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    need_qty: list[str] = []
    need_hours: list[str] = []
    for it in items:
        key = it.get("key")
        rule = rules.FEATURES.get(key or "")
        name = (it.get("name") or "").strip()
        if rule is None:
            if not name:
                raise AppError(422, "NAME_REQUIRED", "Every custom feature needs a name.")
            ident = engine.manual_key(rules.CUSTOM_COMPONENT, name)
            if ident in seen:
                continue
            seen.add(ident)
            if it.get("custom_hours") in (None, ""):
                need_hours.append(name)
                continue
            hours = engine.round_half(_dec(it["custom_hours"], f"Hours for {name}"))
            out.append({"key": None, "name": name[:200], "quantity": 1, "complexity": "low", "source": None,
                        "custom_hours": format(hours, "f")})
            continue
        if key in seen:
            continue  # duplicate feature in the checklist
        seen.add(key)
        complexity = "low" if rule.supporting else it.get("complexity") or rule.default_complexity
        if complexity not in rules.COMPLEXITY:
            raise AppError(422, "INVALID_COMPLEXITY", f"Unknown complexity for {rule.name}.")
        qty = it.get("quantity")
        if rule.repeatable:
            if qty in (None, "") or int(qty) < 1:
                need_qty.append(rule.name)
                continue
            qty = min(int(qty), 500)
        else:
            qty = 1
        # A cited source must be a CONFIRMED decision; anything else is dropped (never scope).
        src = it.get("source") or None
        if src:
            d = confirmed.get(src.get("decision_id"))
            src = {"decision_id": d["key"], "label": d["label"], "quote": d.get("quote") or d.get("value")} if d else None
        out.append({"key": key, "name": rule.name, "quantity": qty, "complexity": complexity, "source": src})
    if need_qty:
        raise AppError(422, "QUANTITY_REQUIRED", "Enter how many for: " + ", ".join(need_qty) + ".", details={"features": need_qty})
    if need_hours:
        raise AppError(422, "HOURS_REQUIRED", "Enter estimated hours for: " + ", ".join(need_hours) + ".", details={"features": need_hours})
    if not out:
        raise AppError(422, "NO_FEATURES", "Keep at least one feature in the checklist.")
    p = ensure_proposal(db, project)
    p.confirmed_features = {"fingerprint": brief["fingerprint"], "brief_version": project.brief_version,
                            "confirmed_at": now().isoformat(), "items": out}
    audit(db, project, user, "user", "proposal_features_confirmed", f"{len(out)} proposal features confirmed")


def _apply_renames(p: Proposal, fresh: list[engine.TaskDraft]) -> None:
    ren = p.component_renames or {}
    for t in fresh:
        t.component = ren.get(t.component, t.component)
        if t.source_kind == "manual":
            t.key = engine.manual_key(t.component, t.name)


def _new_task(p: Proposal, t: engine.TaskDraft, position: int) -> ProposalTask:
    src = t.source or {}
    return ProposalTask(proposal_id=p.id, key=t.key, name=t.name, component=t.component, position=position,
                        source_kind=t.source_kind, source_decision_id=src.get("decision_id"), source_label=src.get("label"),
                        source_quote=src.get("quote"), base_hours=t.base_hours, complexity=t.complexity,
                        quantity=t.quantity, hours=t.hours, is_manually_edited=t.is_manually_edited)


def generate(db: Session, user: User, project: Project, *, replace_customisations: bool = False) -> None:
    brief = current_brief(db, project)
    _require_approved(db, project, brief)
    p = get_proposal(db, project)
    cf = (p.confirmed_features if p else None) or {}
    if not cf.get("items") or p is None:
        raise AppError(409, "FEATURES_NOT_CONFIRMED", "Confirm the feature checklist before generating.")
    if cf.get("fingerprint") != brief["fingerprint"]:
        raise AppError(409, "FEATURES_STALE", "The brief changed since the features were confirmed. Confirm them again.")

    if replace_customisations:
        p.suppressed_keys, p.component_renames, p.custom_components, p.components = [], {}, [], []
    fresh = engine.build_tasks(cf["items"])
    _apply_renames(p, fresh)
    existing = {t.key: t for t in p.tasks}
    plan = engine.merge_regeneration({k: t.is_manually_edited for k, t in existing.items()}, fresh,
                                     p.suppressed_keys or [], replace_customisations)
    for key in plan.delete:
        p.tasks.remove(existing[key])
    db.flush()
    for t in plan.update:
        row = existing[t.key]
        src = t.source or {}
        row.name, row.component, row.source_kind = t.name, t.component, t.source_kind
        row.source_decision_id, row.source_label, row.source_quote = src.get("decision_id"), src.get("label"), src.get("quote")
        row.base_hours, row.complexity, row.quantity, row.hours = t.base_hours, t.complexity, t.quantity, t.hours
    order = {t.key: i for i, t in enumerate(fresh)}
    for t in plan.update:
        existing[t.key].position = order[t.key]
    base = len(fresh)
    for k in plan.keep:
        if k not in order:
            existing[k].position = base + existing[k].position
    for t in plan.insert:
        p.tasks.append(_new_task(p, t, order[t.key]))

    comp_order = list(p.components or [])
    for t in fresh:
        if t.component not in comp_order:
            comp_order.append(t.component)
    p.components = comp_order
    p.snapshot, p.fingerprint, p.brief_version = brief["data"], brief["fingerprint"], project.brief_version
    p.generated_at = now()
    p.revision = (p.revision or 0) + 1
    if p.start_date is None:
        p.start_date = date.today()
    audit(db, project, user, "user", "proposal_generated",
          f"Proposal revision {p.revision} generated" + (" (customisations replaced)" if replace_customisations else ""))


def update_settings(db: Session, user: User, project: Project, body: dict[str, Any]) -> None:
    p = ensure_proposal(db, project)
    if "hourly_rate" in body:
        r = body["hourly_rate"]
        p.hourly_rate = None if r in (None, "") else _dec(r, "Hourly rate", maximum=Decimal("1000000"), allow_zero=True).quantize(engine.PAISA)
    if body.get("hours_per_day") is not None:
        p.hours_per_day = _dec(body["hours_per_day"], "Working hours per day", maximum=Decimal("24"))
    if body.get("workdays") is not None:
        wd = sorted({int(x) for x in body["workdays"]})
        if not wd or any(x < 0 or x > 6 for x in wd):
            raise AppError(422, "INVALID_WORKDAYS", "Choose at least one working day.")
        p.workdays = wd
    for f in ("start_date", "deadline_date"):
        if f in body:
            setattr(p, f, body[f])
    audit(db, project, user, "user", "proposal_settings_updated", "Proposal rate or schedule updated")


def _require_generated(db: Session, project: Project) -> Proposal:
    p = get_proposal(db, project)
    if p is None or p.generated_at is None:
        raise AppError(409, "NOT_GENERATED", "Generate the work breakdown first.")
    return p


def _task(p: Proposal, task_id: int) -> ProposalTask:
    for t in p.tasks:
        if t.id == task_id:
            return t
    raise not_found("Task")


def _check_unique(p: Proposal, component: str, name: str, key: str, exclude_id: int | None = None) -> None:
    for t in p.tasks:
        if t.id == exclude_id:
            continue
        if t.key == key or (t.component == component and engine.norm(t.name) == engine.norm(name)):
            raise AppError(409, "DUPLICATE_TASK", f"“{name}” already exists in {component}.")


def _clean(text: Any, field: str, limit: int) -> str:
    s = str(text or "").strip()
    if not s:
        raise AppError(422, "NAME_REQUIRED", f"{field} is required.")
    return s[:limit]


def add_task(db: Session, user: User, project: Project, component: str, name: str, hours: Any) -> None:
    p = _require_generated(db, project)
    component, name = _clean(component, "Component", 120), _clean(name, "Task name", 200)
    h = engine.round_half(_dec(hours, "Hours"))
    key = engine.manual_key(component, name)
    _check_unique(p, component, name, key)
    p.suppressed_keys = [k for k in (p.suppressed_keys or []) if k != key]  # explicitly re-added
    if component not in (p.components or []):
        p.components = [*(p.components or []), component]
        p.custom_components = [*(p.custom_components or []), component]
    pos = max((t.position for t in p.tasks), default=0) + 1
    p.tasks.append(ProposalTask(proposal_id=p.id, key=key, name=name, component=component, position=pos,
                                source_kind="manual", base_hours=h, complexity="low", quantity=1, hours=h,
                                is_manually_edited=True))
    audit(db, project, user, "user", "proposal_task_added", f"Task added: {name} ({h} h)")


def edit_task(db: Session, user: User, project: Project, task_id: int, body: dict[str, Any]) -> None:
    p = _require_generated(db, project)
    t = _task(p, task_id)
    name = _clean(body["name"], "Task name", 200) if body.get("name") is not None else t.name
    component = _clean(body["component"], "Component", 120) if body.get("component") is not None else t.component
    key = engine.manual_key(component, name) if t.source_kind == "manual" else t.key
    _check_unique(p, component, name, key, exclude_id=t.id)
    if component not in (p.components or []):
        p.components = [*(p.components or []), component]
        p.custom_components = [*(p.custom_components or []), component]
    t.name, t.component, t.key = name, component, key
    if body.get("hours") is not None:
        t.hours = engine.round_half(_dec(body["hours"], "Hours"))
    t.is_manually_edited = True
    audit(db, project, user, "user", "proposal_task_edited", f"Task edited: {t.name} ({t.hours} h)")


def delete_task(db: Session, user: User, project: Project, task_id: int) -> None:
    p = _require_generated(db, project)
    t = _task(p, task_id)
    if t.key not in (p.suppressed_keys or []):
        p.suppressed_keys = [*(p.suppressed_keys or []), t.key]  # regeneration must not bring it back
    p.tasks.remove(t)
    audit(db, project, user, "user", "proposal_task_deleted", f"Task removed: {t.name}")


def add_component(db: Session, user: User, project: Project, name: str) -> None:
    p = _require_generated(db, project)
    name = _clean(name, "Component", 120)
    if name in _component_order(p):
        raise AppError(409, "DUPLICATE_COMPONENT", f"“{name}” already exists.")
    if name not in (p.components or []):
        p.components = [*(p.components or []), name]
    if name not in (p.custom_components or []):
        p.custom_components = [*(p.custom_components or []), name]
    audit(db, project, user, "user", "proposal_component_added", f"Component added: {name}")


def rename_component(db: Session, user: User, project: Project, old: str, new: str) -> None:
    p = _require_generated(db, project)
    new = _clean(new, "Component", 120)
    if old not in _component_order(p):
        raise not_found("Component")
    if new == old:
        return
    if new in _component_order(p):
        raise AppError(409, "DUPLICATE_COMPONENT", f"“{new}” already exists.")
    for t in p.tasks:
        if t.component == old:
            t.component = new
            if t.source_kind == "manual":
                t.key = engine.manual_key(new, t.name)
    ren = dict(p.component_renames or {})
    origin = next((d for d, cur in ren.items() if cur == old), old if old in rules.COMPONENTS else None)
    if origin:
        ren[origin] = new
    p.component_renames = ren
    p.components = [new if c == old else c for c in (p.components or [])]
    p.custom_components = [new if c == old else c for c in (p.custom_components or [])]
    audit(db, project, user, "user", "proposal_component_renamed", f"Component renamed: {old} → {new}")


def delete_component(db: Session, user: User, project: Project, name: str) -> None:
    p = _require_generated(db, project)
    if name not in _component_order(p):
        raise not_found("Component")
    gone = [t for t in p.tasks if t.component == name]
    sup = list(p.suppressed_keys or [])
    for t in gone:
        if t.key not in sup:
            sup.append(t.key)  # rule tasks stay deleted on regeneration
        p.tasks.remove(t)
    p.suppressed_keys = sup
    p.components = [c for c in (p.components or []) if c != name]
    p.custom_components = [c for c in (p.custom_components or []) if c != name]
    audit(db, project, user, "user", "proposal_component_deleted", f"Component removed: {name} ({len(gone)} tasks)")


# ------------------------------------------------------------------ export

def export_context(db: Session, user: User, project: Project, *, acknowledge_changes: bool) -> dict[str, Any]:
    p = _require_generated(db, project)
    if p.hourly_rate is None:
        raise AppError(409, "RATE_REQUIRED", "Enter your hourly rate before exporting.")
    brief = current_brief(db, project)
    changes = engine.diff(p.snapshot, brief["data"])
    if changes and not acknowledge_changes:
        raise AppError(409, "BRIEF_CHANGED", "The brief changed after this proposal was generated.",
                       details={"changes": changes})
    state = proposal_state(db, project)
    snap_items = {d["key"]: d for d in (p.snapshot or {}).get("decisions", [])}
    # The PDF describes the brief the proposal was generated from (its snapshot), not later edits.
    scope = [{"label": d["label"], "value": d["value"]} for d in snap_items.values()
             if d["status"] == "confirmed" and d.get("value")]
    constraints = [{"label": snap_items[k]["label"], "value": snap_items[k].get("value") if snap_items[k]["status"] == "confirmed" else None,
                    "status": snap_items[k]["status"]} for k in rules.CONSTRAINT_DECISIONS if k in snap_items]
    open_q = [{"label": d["label"], "status": d["status"]} for d in snap_items.values() if d["status"] in ("unclear", "missing")]
    audit(db, project, user, "user", "proposal_exported", f"Proposal revision {p.revision} exported as PDF")
    return {
        "project": project.name, "client": project.client.name, "business": project.client.business,
        "channel": project.channel, "revision": p.revision, "brief_version": p.brief_version,
        "fingerprint": p.fingerprint, "generated_at": p.generated_at, "scope": scope,
        "exclusions": (p.snapshot or {}).get("exclusions", []), "open_questions": open_q, "constraints": constraints,
        "proposal": state["proposal"], "settings": state["settings"], "deadline": state["deadline"],
        "hourly_rate": p.hourly_rate, "changes_acknowledged": changes,
    }

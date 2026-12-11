"""Composed brief (only confirmed information; unresolved fields say "To be confirmed"),
timeline and dashboard."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.missing import compute_readiness, is_open
from ..models import Approval, AuditEvent, Exclusion, Message, Project, ReplyProposal, ScopeFinding, User
from .common import decisions_for, display_value, project_status_label, ser_approval, ser_finding

TBC = "To be confirmed"
GROUPS = {
    "deliverables": ("pages", "features"),
    "constraints": ("deadline", "budget", "revisions"),
    "responsibilities": ("content_owner", "design_brand", "hosting", "domain", "maintenance", "approver"),
}


def compose_brief(db: Session, project: Project) -> dict:
    ds = [d for d in decisions_for(db, project) if not d.removed]
    by_key = {d.key: d for d in ds}

    def row(d):
        val = display_value(d) if d.status == "confirmed" else ("Not applicable" if d.status == "not_applicable" else TBC)
        return {"decision_id": d.key, "label": d.label, "value": val, "status": d.status, "quote": d.quote, "edited": d.origin == "edit"}

    sections = {name: [row(by_key[k]) for k in keys if k in by_key] for name, keys in GROUPS.items()}
    extras = [d for d in ds if d.kind != "canonical"]
    sections["deliverables"] += [row(d) for d in extras if d.status == "confirmed"]
    confirmed = [row(d) for d in ds if d.status == "confirmed"]
    missing = [{"decision_id": d.key, "label": d.label, "status": d.status, "priority": d.priority} for d in ds if is_open(d)]
    excl = db.scalars(select(Exclusion).where(Exclusion.project_id == project.id, Exclusion.deleted.is_(False))).all()
    acceptance = by_key.get("acceptance")
    dod = display_value(acceptance) if acceptance and acceptance.status == "confirmed" else TBC
    summary = f"{project.name} for {project.client.name}" + (f" ({project.client.business})" if project.client.business else "")

    md = [f"# Project brief: {project.name}", "", f"Client: {project.client.name}  ", f"Brief version: v{project.brief_version}", ""]
    for title, key in (("Deliverables", "deliverables"), ("Constraints", "constraints"), ("Responsibilities", "responsibilities")):
        md.append(f"## {title}")
        md += [f"- **{r['label']}:** {r['value']}" for r in sections[key]] or ["- None"]
        md.append("")
    md += ["## Not included"] + ([f"- {e.text}" for e in excl] or ["- None listed"]) + [""]
    md += ["## Still to confirm"] + ([f"- {m['label']} ({m['status']})" for m in missing] or ["- Nothing"]) + [""]
    md += ["## Definition of done", dod]
    return {"summary": summary, "project_type": project.project_type, "version": project.brief_version,
            "confirmed": confirmed, **sections, "missing": missing,
            "exclusions": [{"id": e.id, "text": e.text, "source": e.source} for e in excl],
            "definition_of_done": dod, "markdown": "\n".join(md)}


def timeline(db: Session, project: Project) -> list[dict]:
    events = db.scalars(select(AuditEvent).where(AuditEvent.project_id == project.id).order_by(AuditEvent.created_at, AuditEvent.id)).all()
    return [{"id": e.id, "type": e.event_type, "actor": e.actor, "summary": e.summary, "data": e.data,
             "created_at": e.created_at.isoformat()} for e in events]


def dashboard(db: Session, user: User) -> dict:
    projects = db.scalars(select(Project).where(Project.owner_id == user.id).order_by(Project.updated_at.desc())).all()
    rows = []
    totals = {"projects": len(projects), "pending_clarifications": 0, "missing_critical": 0, "pending_approvals": 0, "open_findings": 0}
    for p in projects:
        ds = decisions_for(db, p)
        r = compute_readiness(ds)
        pending_props = len(db.scalars(select(ReplyProposal.id).where(ReplyProposal.project_id == p.id, ReplyProposal.state == "pending")).all())
        approvals = len(db.scalars(select(Approval.id).where(Approval.project_id == p.id, Approval.status == "pending")).all())
        findings = len(db.scalars(select(ScopeFinding.id).where(ScopeFinding.project_id == p.id, ScopeFinding.status == "open")).all())
        crit = sum(1 for d in ds if is_open(d) and d.priority == "critical")
        label = project_status_label(db, p, r, pending_props)
        if label in ("Questions ready", "Waiting for reply", "Reply to review"):
            totals["pending_clarifications"] += 1
        totals["missing_critical"] += crit
        totals["pending_approvals"] += approvals
        totals["open_findings"] += findings
        rows.append({"id": p.id, "name": p.name, "client_name": p.client.name, "business": p.client.business,
                     "channel": p.channel, "status_label": label, "analysis_mode": p.analysis_mode,
                     "counts": r.counts, "ready_to_quote": r.ready_to_quote, "ready_to_build": r.ready_to_build,
                     "missing_critical": crit, "pending_proposals": pending_props, "pending_approvals": approvals,
                     "open_findings": findings, "updated_at": p.updated_at.isoformat()})
    pids = [p.id for p in projects]
    by_id = {p.id: p for p in projects}
    recent = db.scalars(select(ScopeFinding).where(ScopeFinding.project_id.in_(pids)).order_by(ScopeFinding.id.desc()).limit(5)).all() if pids else []
    pend = db.scalars(select(Approval).where(Approval.project_id.in_(pids), Approval.status.in_(("pending", "approved"))).order_by(Approval.id.desc())).all() if pids else []
    return {"totals": totals, "projects": rows,
            "recent_findings": [{**ser_finding(f), "project_id": f.project_id, "project_name": by_id[f.project_id].name} for f in recent],
            "approvals": [ser_approval(a, by_id[a.project_id]) for a in pend]}


def messages_of(db: Session, project: Project) -> list[Message]:
    return list(db.scalars(select(Message).where(Message.project_id == project.id)).all())

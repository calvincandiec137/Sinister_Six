"""Composed brief (only confirmed information; unresolved fields say "To be confirmed"),
timeline and dashboard."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import html as html_lib

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..engine.missing import compute_readiness, is_open
from ..models import Approval, AuditEvent, Exclusion, Message, Project, ReplyProposal, ScopeFinding, User
from .common import audit, decisions_for, display_value, project_status_label, ser_approval, ser_finding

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


def delete_project(db: Session, project: Project) -> int:
    """Permanently delete a project and all cascaded workspace rows."""
    pid = project.id
    db.execute(delete(Project).where(Project.id == pid))
    db.commit()
    return pid


def compose_quote(
    db: Session,
    user: User,
    project: Project,
    *,
    quoted_amount: str | None = None,
    validity_days: int = 14,
    payment_terms: str | None = None,
    notes: str | None = None,
) -> dict:
    """Generate a structured, evidence-backed scope & quote summary tied to the current brief_version."""
    brief = compose_brief(db, project)
    ds = [d for d in decisions_for(db, project) if not d.removed]
    readiness = compute_readiness(ds)
    by_key = {d.key: d for d in ds}

    budget_dec = by_key.get("budget")
    deadline_dec = by_key.get("deadline")
    resolved_amount = (
        (quoted_amount or "").strip()
        or (display_value(budget_dec) if budget_dec and budget_dec.status == "confirmed" else "")
        or TBC
    )
    timeline_target = (
        display_value(deadline_dec) if deadline_dec and deadline_dec.status == "confirmed" else TBC
    )
    resolved_terms = (payment_terms or "").strip() or "50% upfront to start, 50% upon completion"
    extra_notes = (notes or "").strip()

    now = datetime.now(timezone.utc)
    valid_until = now + timedelta(days=validity_days)
    generated_str = now.strftime("%d %b %Y")
    valid_str = valid_until.strftime("%d %b %Y")

    # Confirmed items only for the formal deliverables/constraints/responsibilities summary
    confirmed_deliv = [r for r in brief["deliverables"] if r["status"] == "confirmed"]
    confirmed_const = [r for r in brief["constraints"] if r["status"] == "confirmed"]
    confirmed_resp = [r for r in brief["responsibilities"] if r["status"] == "confirmed"]
    exclusions = brief["exclusions"]
    open_items = brief["missing"]
    dod = brief["definition_of_done"]

    md_lines = [
        f"# Scope & Quote Proposal: {project.name}",
        "",
        f"**Client:** {project.client.name}" + (f" ({project.client.business})" if project.client.business else ""),
        f"**Brief Version:** v{project.brief_version}",
        f"**Generated:** {generated_str} · **Valid Until:** {valid_str}",
        f"**Quoted Investment:** {resolved_amount}",
        f"**Target Timeline:** {timeline_target}",
        f"**Payment Terms:** {resolved_terms}",
        "",
    ]
    if not readiness.ready_to_quote:
        md_lines += [
            "> **Note:** Some critical quoting decisions are still open and marked as To be confirmed below.",
            "",
        ]
    for title, rows in (
        ("Confirmed Deliverables", confirmed_deliv),
        ("Confirmed Constraints", confirmed_const),
        ("Responsibilities", confirmed_resp),
    ):
        md_lines.append(f"## {title}")
        md_lines += [f"- **{r['label']}:** {r['value']}" for r in rows] or [f"- {TBC}"]
        md_lines.append("")

    md_lines += ["## Not Included (Out of Scope)"]
    md_lines += [f"- {e['text']}" for e in exclusions] or ["- None explicitly listed"]
    md_lines.append("")

    if open_items:
        md_lines += ["## Open Items (To Be Confirmed)"]
        md_lines += [f"- {m['label']} ({m['status']}, {m['priority']})" for m in open_items]
        md_lines.append("")

    md_lines += ["## Definition of Done", dod, ""]
    if extra_notes:
        md_lines += ["## Notes", extra_notes, ""]

    esc = html_lib.escape

    def html_rows(rows: list[dict]) -> str:
        if not rows:
            return f'<tr><td colspan="2" class="muted">{esc(TBC)}</td></tr>'
        return "".join(
            f"<tr><th>{esc(str(r['label']))}</th><td>{esc(str(r['value']))}</td></tr>"
            for r in rows
        )

    excl_html = (
        "".join(f"<li>{esc(str(e['text']))}</li>" for e in exclusions)
        if exclusions
        else '<li class="muted">None explicitly listed</li>'
    )
    open_html = (
        "".join(
            f"<li><strong>{esc(str(m['label']))}</strong> — {esc(str(m['status']))} ({esc(str(m['priority']))})</li>"
            for m in open_items
        )
        if open_items
        else '<li class="muted">All scope decisions confirmed</li>'
    )
    notes_html = f'<section><h2>Notes</h2><p>{esc(extra_notes)}</p></section>' if extra_notes else ""
    warn_html = (
        '<div class="warn">Warning: Critical quoting items are still unconfirmed and listed under Open Items.</div>'
        if not readiness.ready_to_quote
        else ""
    )

    doc_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Proposal — {esc(project.name)} (Brief v{project.brief_version})</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.55; }}
    header {{ border-bottom: 2px solid #111827; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }}
    h1 {{ margin: 0; font-size: 26px; }}
    .meta {{ font-size: 13px; color: #4b5563; margin-top: 4px; }}
    .badge {{ display: inline-block; font-family: monospace; font-size: 12px; padding: 3px 8px; border: 1px solid #7474b8; color: #4a4a94; background: #f3f3fb; }}
    .summary {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 24px; }}
    .box {{ border: 1px solid #d1d5db; padding: 12px 14px; background: #f9fafb; }}
    .box span {{ display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; }}
    .box strong {{ font-size: 15px; color: #111827; }}
    .warn {{ border-left: 3px solid #d97706; background: #fffbeb; padding: 10px 14px; margin-bottom: 20px; font-size: 13.5px; }}
    section {{ margin-bottom: 22px; }}
    h2 {{ font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #374151; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin-bottom: 10px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
    th, td {{ text-align: left; padding: 8px 10px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }}
    th {{ width: 220px; color: #374151; font-weight: 600; }}
    ul {{ margin: 0; padding-left: 20px; }}
    li {{ margin-bottom: 4px; font-size: 14px; }}
    .muted {{ color: #6b7280; }}
    footer {{ margin-top: 36px; padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; display: flex; justify-content: space-between; }}
    @media print {{ body {{ margin: 0; }} }}
  </style>
</head>
<body>
  <header>
    <div>
      <h1>{esc(project.name)}</h1>
      <div class="meta">Prepared for <strong>{esc(project.client.name)}</strong>{f" ({esc(project.client.business)})" if project.client.business else ""} · Generated {esc(generated_str)}</div>
    </div>
    <span class="badge">Brief v{project.brief_version} · Valid until {esc(valid_str)}</span>
  </header>
  {warn_html}
  <div class="summary">
    <div class="box"><span>Quoted Investment</span><strong>{esc(resolved_amount)}</strong></div>
    <div class="box"><span>Target Timeline</span><strong>{esc(timeline_target)}</strong></div>
    <div class="box"><span>Payment Terms</span><strong>{esc(resolved_terms)}</strong></div>
  </div>
  <section><h2>Deliverables</h2><table>{html_rows(confirmed_deliv)}</table></section>
  <section><h2>Constraints</h2><table>{html_rows(confirmed_const)}</table></section>
  <section><h2>Responsibilities</h2><table>{html_rows(confirmed_resp)}</table></section>
  <section><h2>Not Included (Out of Scope)</h2><ul>{excl_html}</ul></section>
  <section><h2>Open Items</h2><ul>{open_html}</ul></section>
  <section><h2>Definition of Done</h2><p>{esc(dod)}</p></section>
  {notes_html}
  <footer><span>Evidence-backed proposal tied to Brief v{project.brief_version}</span><span>Generated with BriefReady</span></footer>
</body>
</html>"""

    audit(
        db,
        project,
        user,
        "user",
        "quote_generated",
        f"Generated scope & quote proposal from brief v{project.brief_version}.",
        {"brief_version": project.brief_version, "ready_to_quote": readiness.ready_to_quote, "quoted_amount": resolved_amount},
    )
    db.commit()

    return {
        "project_id": project.id,
        "project_name": project.name,
        "client_name": project.client.name,
        "business": project.client.business,
        "brief_version": project.brief_version,
        "ready_to_quote": readiness.ready_to_quote,
        "generated_at": generated_str,
        "valid_until": valid_str,
        "quoted_amount": resolved_amount,
        "timeline_target": timeline_target,
        "payment_terms": resolved_terms,
        "deliverables": confirmed_deliv,
        "constraints": confirmed_const,
        "responsibilities": confirmed_resp,
        "exclusions": exclusions,
        "open_items": open_items,
        "definition_of_done": dod,
        "markdown": "\n".join(md_lines),
        "html": doc_html,
    }

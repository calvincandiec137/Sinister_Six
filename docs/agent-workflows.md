# Agent workflows

All agents receive **masked** text (Privacy Shield runs first), are told the client text is untrusted
data, have no tools, return JSON validated against a strict schema, and get **one** repair attempt.
Structural errors that survive the repair produce a controlled `503 AI_UNAVAILABLE`. Quotes that still
fail the exact-substring check are **dropped**, never kept.

## The 12 canonical decisions

`pages, features, content_owner, design_brand, hosting, domain, deadline, budget, revisions,
acceptance, maintenance, approver`. These come from the existing fixtures. Descriptions and
detection patterns were added and are provisional until the project owner confirms them.

States: `missing`, `unclear`, `confirmed`, `not_applicable`.

## Agent 1: Extractor (`llm/analyse.py: propose_items`)

Request → mask → model returns `{items: [{decision_id, quote}], vague_terms}` → validate (known IDs,
at most one item per decision, exact quotes, vague terms present verbatim) → engine `classify()` sets
Confirmed or Unclear, looking only at the decision's own quote:
* hedge in quote → Unclear (`Hedged: "maybe"`)
* vague term in quote → Unclear (`Vague term: "modern"`)
* precision rule fails (pages/budget/deadline/revisions need a number or date) → Unclear
* otherwise → Confirmed (`Quote found and passes the rule for X.`)

Then the project type is **suggested** by keyword (the user confirms it), the brief version is
recorded and the first question round is generated. Failure: the message stays saved, no decisions
are created, and the UI offers Retry or rules-only analysis.

## Dynamic Missing Information Engine (`engine/missing.py`)

Inputs: canonical decisions + confirmed project template (`registry/templates.py`: business, booking,
e-commerce, portfolio, landing page, CRM) + template N/A defaults + user-added items + current states.
Output: open, applicable items only, sorted critical → important → optional, blocking first.
Fields: `requirement_id, label, description, category, status, priority, source, applicable, blocking,
suggested_question, evidence_quote`. Recomputed on every read. Template items start Missing and can
only be confirmed by the user or a reviewed reply.

Questions: bank questions (verbatim from the original app) plus template/custom questions. Picks the
top 5 by open priority weight and shows them in stable bank order. Each decision is asked at most once.

## Agent 2: Reply Matcher (`llm/clarify.py: propose_matches`)

Inputs: original request, reply, open items (canonical + template + custom), and the **persisted
numbering of the round that was sent**. Output `{matches, new_scope}`. The engine then:
* drops quotes that are not in the reply and IDs that are not open,
* moves hedged matches to `unresolved`,
* moves a match inside numbered answer *n* to `unresolved` if question *n* does not close that decision,
* classifies each match and stores it as a **pending `ReplyProposal`**, which changes nothing until
  the user clicks Apply. Applying skips decisions that are no longer open, so confirmed or edited
  values are never overwritten.
* new_scope items become `ScopeFinding(source="reply")`. No separate Scope Guard call is made.

Rules-only mode parses `1) ... 2) ...` segments, splits multi-decision answers by decision patterns,
and treats hedged sentences that mention a feature as new scope.

## Agent 3: Drafter (`llm/draft.py: propose_wrapper`)

The model receives only the channel, the `[NAME_1]` placeholder and the question **topics**, never the
question text. It returns three wrappers (short, friendly, formal): greeting, intro, closing.
Code checks each wrapper: no digits (except `[NAME_n]`), currency, links, emails or `?`; length
limits 120/200/120; forbidden phrases (guarantee, deliver, price, promise...); policy regexes R7–R10.
Invalid variants are dropped. The plain template is always included and works without a model.
Assembly is deterministic: questions inserted verbatim and numbered; Gmail uses the project's thread
subject exactly and appends the signature; WhatsApp has no subject. The final message is checked
again (R6 limit, R7–R10 on non-question lines, placeholders, Gmail subject present).

Approval: `Send for approval` → `Approval(pending)` → Approve / Reject → Copy → "I sent it — mark as
sent" (marks the question round as sent and records an outbound message). User edits are re-checked
on submit, and the approval records whether the text was edited by the user.

## Agent 4: Scope Guard (`llm/scope.py: propose_scope_findings`)

1. Deterministic: parse page counts (including word numbers), revision rounds, money and dates in the
   new message and compare them with **stored** confirmed values. A different value gives `changed`
   (with a change verb) or `contradiction`. Exclusion keywords give `excluded`.
2. Semantic: the model sees the confirmed brief, the Not Included list and the message, and returns
   `{kind, decision_id, quote}`.
3. Engine: Evidence Lock; `changed` or `contradiction` on an unconfirmed decision becomes `new`; `excluded`
   with no matching exclusion becomes `new`; duplicates (same quote, overlapping evidence, earlier
   findings) and repeats of the brief are dropped.
4. Severity by code (`SEVERITY_POLICY`): changes on pages, features, budget, deadline or revisions are
   high; new or excluded requests are medium; hedged requests are low.
5. `brief_value` is always copied from the stored brief. The only cost sentence is
   "This may affect the quote."

Actions: **Ask client** (adds the fixed template question to the draft round), **Add to brief**
(requires `confirm=true`, writes history and a new brief version), **Ignore** (kept in history).
If the model fails, deterministic findings are still shown and the UI says semantic analysis was
unavailable.

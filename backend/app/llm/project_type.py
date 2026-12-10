"""AI-assisted project-type suggestion for the Dynamic Missing Information Engine.
The result is only ever stored as a SUGGESTION; templates load after the user confirms."""
from __future__ import annotations

import json

from ..engine.evidence import locate
from ..registry.templates import TEMPLATES
from ..schemas.agents import ProjectTypeOutput
from .client import LLMProvider
from .prompts import PROJECT_TYPE_SYSTEM
from .structured import generate


def propose_project_type(provider: LLMProvider, masked_text: str) -> tuple[str | None, str | None]:
    """Returns (project_type_id or None, exact evidence quote or None)."""
    types = [{"id": t.id, "label": t.label} for t in TEMPLATES]
    user = (f"<project_types>\n{json.dumps(types)}\n</project_types>\n\n"
            f"<client_request>\n{masked_text}\n</client_request>")

    def validate(out: ProjectTypeOutput) -> tuple[list[str], list[str]]:
        evidence = []
        if out.project_type is not None and out.project_type != "other":
            if not out.quote:
                evidence.append("quote is required when project_type is set")
            elif locate(out.quote, masked_text) is None:
                evidence.append("quote is not an exact substring of the request")
        return [], evidence

    out, residual, _ = generate(provider, purpose="project_type", system=PROJECT_TYPE_SYSTEM, user=user,
                                model_cls=ProjectTypeOutput, validate=validate, max_tokens=1000)
    if residual or out.project_type is None:
        return None, None  # unsupported suggestion is dropped (Evidence Lock)
    return out.project_type, out.quote

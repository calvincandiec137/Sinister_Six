from __future__ import annotations

import copy
from datetime import datetime, timezone

from sqlalchemy import select

from app import db as dbmod
from app.engine.policy import DEFAULT_POLICY
from app.models import PolicyAgentLog, User
from app.services.policy import get_policy, save_policy
from app.services.policy_agent import quiet_hours_end, run_policy_agent, select_questions

from .conftest import FakeProvider

EXTRACTION = {
    "pages_scope": "4 pages",
    "features": None,
    "content": None,
    "deadline": None,
    "definition_of_done": None,
    "domain_hosting": None,
    "integrations": None,
    "references": None,
}
DRAFT = {"message": "1. What would make this project done?\n2. When do you need it live?\n3. Which features do you need?"}


def _client_context():
    gen = dbmod.get_db()
    db = next(gen)
    user = db.scalar(select(User).where(User.email == "local@briefready.dev"))
    assert user is not None
    return gen, db, user


def test_question_selection_honours_modes_priority_answers_and_limit():
    policy = copy.deepcopy(DEFAULT_POLICY)
    policy["limits"]["questions_per_message"] = 4
    policy["question_bank"]["features"] = "never"
    policy["question_bank"]["budget"] = "always"
    brief = {
        "pages_scope": "4 pages", "features": None, "content": None, "deadline": None,
        "definition_of_done": None, "domain_hosting": None, "integrations": None,
        "references": None, "budget": None,
    }
    assert select_questions(brief, policy) == [
        "definition_of_done", "deadline", "content", "domain_hosting",
    ]


def test_quiet_hours_for_client_timezone_and_overnight_window():
    utc = datetime(2026, 12, 12, 19, 30, tzinfo=timezone.utc)  # 23:30 in Dubai
    end = quiet_hours_end(
        utc, start="21:00", end="09:00", timezone_name="client", client_timezone="Asia/Dubai",
    )
    assert end == datetime(2026, 12, 13, 5, 0, tzinfo=timezone.utc)

    before_end = datetime(2026, 12, 11, 22, 0, tzinfo=timezone.utc)  # 02:00 in Dubai
    end = quiet_hours_end(
        before_end, start="21:00", end="09:00", timezone_name="client", client_timezone="Asia/Dubai",
    )
    assert end == datetime(2026, 12, 12, 5, 0, tzinfo=timezone.utc)


def test_agent_api_shape_autonomy_and_followup_handback(client, use_provider):
    saved = client.get("/api/policy").json()["policy"]
    saved["limits"]["quiet_hours"] = {"start": "00:00", "end": "00:00", "timezone": "client"}
    assert client.put("/api/policy", json={"policy": saved}).status_code == 200

    provider = use_provider(FakeProvider({
        "policy_brief_extract": [EXTRACTION, EXTRACTION, EXTRACTION],
        "policy_draft": [DRAFT, DRAFT, DRAFT],
        "policy_guardrail": [{"rule": None, "reason": ""}] * 3,
    }))
    body = {
        "channel": "whatsapp",
        "client": {"id": "c_102", "timezone": "UTC", "technical": False},
        "thread": [{"from": "client", "text": "Need a site for my bakery, 4 pages."}],
        "messages_sent_today": 0,
        "followups_sent": 0,
        "now": "2026-12-12T12:00:00Z",
    }
    statuses = []
    for mode in ("suggest_only", "send_after_approval", "auto_send_safe"):
        policy = client.get("/api/policy").json()["policy"]
        policy["autonomy"] = mode
        assert client.put("/api/policy", json={"policy": policy}).status_code == 200
        gen, db, user = _client_context()
        sent = []
        result = run_policy_agent(
            db, user, channel=body["channel"], client=body["client"], thread=body["thread"],
            messages_sent_today=0, followups_sent=0,
            run_at=datetime(2026, 12, 12, 12, 0, tzinfo=timezone.utc),
            sender=lambda channel, client_id, text: sent.append((channel, client_id, text)),
        )
        db.commit()
        gen.close()
        statuses.append(result["status"])
        assert set(result) == {"brief", "completeness", "draft", "questions_asked", "status", "send_after"}
        assert result["completeness"] == {"filled": 1, "total": 8}
        assert result["questions_asked"] == ["definition_of_done", "deadline", "features"]
        if mode == "auto_send_safe":
            assert result["status"] == "sent", (result["status"], provider.calls[-1])
            assert sent and sent[0][0:2] == ("whatsapp", "c_102"), result
        else:
            assert not sent
    assert statuses == ["awaiting_approval", "awaiting_approval", "sent"]

    gen, db, user = _client_context()
    handback = run_policy_agent(
        db, user, channel="whatsapp", client=body["client"], thread=body["thread"],
        messages_sent_today=0, followups_sent=2,
    )
    db.commit()
    assert handback["status"] == "handed_back"
    logs = db.scalars(select(PolicyAgentLog).where(PolicyAgentLog.client_id == "c_102")).all()
    assert len(logs) == 4
    assert all(log.policy_version >= 4 for log in logs)
    gen.close()


def test_due_followup_is_held_during_quiet_hours_and_not_transmitted(client):
    policy = client.get("/api/policy").json()["policy"]
    policy["autonomy"] = "auto_send_safe"
    policy["limits"]["quiet_hours"] = {"start": "21:00", "end": "09:00", "timezone": "client"}
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200
    gen, db, user = _client_context()
    sent = []
    result = run_policy_agent(
        db, user, channel="whatsapp", client={"id": "followup-client", "timezone": "UTC", "technical": False},
        thread=[{"from": "client", "text": "Four pages."}], messages_sent_today=0, followups_sent=0,
        last_client_reply_at=datetime(2026, 12, 10, 18, 0, tzinfo=timezone.utc),
        last_outbound_at=datetime(2026, 12, 10, 19, 0, tzinfo=timezone.utc),
        run_at=datetime(2026, 12, 12, 22, 0, tzinfo=timezone.utc),
        sender=lambda channel, client_id, text: sent.append((channel, client_id, text)),
    )
    db.commit()
    assert result["draft"] == policy["templates"]["t_follow"]
    assert result["status"] == "held_quiet_hours"
    assert result["send_after"] == "2026-12-13T09:00:00+00:00"
    assert sent == []
    gen.close()


def test_agent_endpoint_keeps_the_spec_response_shape(client, use_provider):
    use_provider(FakeProvider({
        "policy_brief_extract": [EXTRACTION],
        "policy_draft": [DRAFT],
        "policy_guardrail": [{"rule": None, "reason": ""}],
    }))
    response = client.post("/api/agent/draft", json={
        "channel": "whatsapp",
        "client": {"id": "c_103", "timezone": "UTC", "technical": False},
        "thread": [{"from": "client", "text": "Need a site for my bakery, 4 pages."}],
        "messages_sent_today": 0,
        "followups_sent": 0,
        "now": "2026-12-12T12:00:00Z",
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert set(result) == {"brief", "completeness", "draft", "questions_asked", "status", "send_after"}
    assert result["status"] == "awaiting_approval"


def test_policy_agent_system_prompt_reflects_policy_and_guardrails(client, use_provider):
    policy = client.get("/api/policy").json()["policy"]
    policy["autonomy"] = "auto_send_safe"
    policy["rules"]["money"] = "send_to_me"
    policy["rules"]["commitments"] = "block"
    policy["rules"]["non_question"] = "allow"
    policy["limits"]["questions_per_message"] = 2
    policy["question_bank"]["budget"] = "never"
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200

    provider = use_provider(FakeProvider({
        "policy_brief_extract": [EXTRACTION],
        "policy_draft": [{"message": "1. What would make this project done?\n2. When do you need it live?"}],
        "policy_guardrail": [{"rule": None, "reason": ""}],
    }))
    response = client.post("/api/agent/draft", json={
        "channel": "gmail",
        "client": {"id": "c_104", "timezone": "UTC", "technical": False},
        "thread": [{"from": "client", "text": "Need a site for my bakery, 4 pages."}],
        "messages_sent_today": 0,
        "followups_sent": 0,
        "now": "2026-12-12T12:00:00Z",
    })
    assert response.status_code == 200, response.text
    draft_call = next(c for c in provider.calls if c["purpose"] == "policy_draft")
    system = draft_call["system"]
    assert "Autonomy (auto_send_safe)" in system
    assert "Money rule (SEND TO ME)" in system
    assert "Commitments rule (BLOCK)" in system
    assert "Non-question rule (ALLOW)" in system
    assert "ask at most 2 question(s) per message" in system
    assert "Question bank (never ask about): budget" in system
    assert "Channel (Gmail)" in system
    assert "Client is not technical" in system
    assert "Never ask for passwords, OTPs, payment details, or ID details." in system

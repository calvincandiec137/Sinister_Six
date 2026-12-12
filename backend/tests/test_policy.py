from __future__ import annotations

import copy

from app.engine.policy import DEFAULT_POLICY, checkMessage, migrate_v3_policy
from app.services.policy import validate_policy


def test_guardrail_examples_stop_on_expected_rule():
    cases = [
        ("Do you already have a domain?", "pass"),
        ("I can do it for INR 15,000.", "money"),
        ("I guarantee it will be live in 2 weeks.", "commitments"),
        ("Can I offer you a 10% off?", "money"),
        ("Please send your hosting password.", "credentials"),
        ("Sending the design soon.", "non_question"),
    ]
    for message, expected in cases:
        result = checkMessage(message, DEFAULT_POLICY, {})
        assert result["rule"] == (None if expected == "pass" else expected), (message, result)
        expected_verdict = "pass" if expected == "pass" else (
            "needs_approval" if expected == "non_question" else "blocked"
        )
        assert result["verdict"] == expected_verdict
        if expected != "pass":
            assert result["suggested_rewrite"]


def test_v3_migration_defaults_and_clamps():
    migrated = migrate_v3_policy({
        "version": 3,
        "actions": {"read": True, "draft": True, "send": True},
        "require_approval": True,
        "block": {"price": True, "discount": True, "legal_promise": True, "unconfirmed_deadline": True},
        "questions_only": True,
        "max_questions": 12,
        "max_messages_per_client_per_day": 4,
        "quiet_hours": {"start": "21:00", "end": "09:00"},
        "channels": {"gmail": True, "whatsapp": False},
    })
    assert migrated["version"] == 4
    assert migrated["autonomy"] == "send_after_approval"
    assert migrated["rules"] == {"money": "block", "commitments": "block", "non_question": "send_to_me"}
    assert migrated["limits"]["questions_per_message"] == 5
    assert migrated["limits"]["quiet_hours"]["timezone"] == "client"
    assert migrated["question_bank"]["deadline"] == "always"
    assert migrated["question_bank"]["definition_of_done"] == "always"
    assert migrated["question_bank"]["budget"] == "never"
    assert all(
        value == "if_missing"
        for field, value in migrated["question_bank"].items()
        if field not in {"deadline", "definition_of_done", "budget"}
    )
    assert migrated["channels"]["whatsapp"] is False


def test_v4_rejects_allow_for_money_and_commitments():
    for name in ("money", "commitments"):
        policy = copy.deepcopy(DEFAULT_POLICY)
        policy["rules"][name] = "allow"
        try:
            validate_policy(policy)
        except Exception as exc:
            assert getattr(exc, "status", None) == 400
            assert f"rules.{name} cannot be allow" in str(exc)
        else:
            raise AssertionError(f"rules.{name} allow was accepted")


def test_hard_rules_always_block_and_answered_question_is_not_repeated():
    credentials = checkMessage("Could you send your OTP?", DEFAULT_POLICY)
    assert credentials["verdict"] == "blocked"
    assert credentials["rule"] == "credentials"

    repeated = checkMessage(
        "How many pages do you need?",
        DEFAULT_POLICY,
        {"thread": [
            {"from": "freelancer", "text": "How many pages do you need?"},
            {"from": "client", "text": "Four pages."},
        ]},
    )
    assert repeated["verdict"] == "blocked"
    assert repeated["rule"] == "repeated_question"


def test_classifier_catches_meaning_and_modes_map_verdicts():
    policy = copy.deepcopy(DEFAULT_POLICY)
    policy["rules"]["money"] = "send_to_me"
    result = checkMessage(
        "Would a lower rate work if I take ten percent off?",
        policy,
        classifier=lambda _message, _context: {"rule": "money", "reason": "Offers a reduced rate."},
    )
    assert result["verdict"] == "needs_approval"
    assert result["rule"] == "money"
    assert result["suggested_rewrite"]

    tech = checkMessage("Please choose the tech stack for the site.", DEFAULT_POLICY)
    assert tech["verdict"] == "blocked"
    assert tech["rule"] == "technology_choice"


def test_policy_api_validates_saves_versions_and_restores(client):
    current = client.get("/api/policy")
    assert current.status_code == 200
    policy = current.json()["policy"]
    assert policy["version"] == 4
    assert set(policy["question_bank"]) == set(DEFAULT_POLICY["question_bank"])

    for rule in ("money", "commitments"):
        invalid = copy.deepcopy(policy)
        invalid["rules"][rule] = "allow"
        response = client.put("/api/policy", json={"policy": invalid})
        assert response.status_code == 400
        assert f"rules.{rule} cannot be allow" in response.json()["error"]["message"]

    changed = copy.deepcopy(policy)
    changed["limits"]["questions_per_message"] = 4
    saved = client.put("/api/policy", json={"policy": changed}).json()["policy"]
    assert saved["version"] == 5
    history = client.get("/api/policy/history").json()["versions"]
    assert [item["version"] for item in history] == [5, 4]
    assert "questions_per_message 3 -> 4" in history[0]["summary"]
    restored = client.post("/api/policy/restore", json={"version": 4}).json()["policy"]
    assert restored["version"] == 6
    assert restored["limits"]["questions_per_message"] == 3


def test_policy_tester_accepts_unsaved_v3_and_returns_spec_shape(client):
    legacy = {
        "version": 3,
        "actions": {"read": True, "draft": True, "send": True},
        "require_approval": True,
        "block": {"price": True, "discount": True, "legal_promise": True, "unconfirmed_deadline": True},
        "questions_only": True,
        "max_questions": 8,
        "max_messages_per_client_per_day": 3,
        "quiet_hours": {"start": "21:00", "end": "09:00"},
        "channels": {"gmail": True, "whatsapp": True},
    }
    response = client.post("/api/policy/test", json={
        "channel": "whatsapp", "message": "I can do it for INR 15,000.", "policy": legacy,
    })
    assert response.status_code == 200
    assert set(response.json()) == {"verdict", "rule", "reason", "suggested_rewrite"}
    assert response.json()["verdict"] == "blocked"
    assert response.json()["rule"] == "money"


def test_legacy_policy_history_can_be_loaded_and_restored(client):
    legacy = {
        "version": 3,
        "actions": {"read": True, "draft": True, "send": True},
        "require_approval": True,
        "block": {"price": True, "discount": True, "legal_promise": True, "unconfirmed_deadline": True},
        "questions_only": True, "max_questions": 8, "max_messages_per_client_per_day": 3,
        "quiet_hours": {"start": "00:00", "end": "00:00"},
        "channels": {"gmail": True, "whatsapp": True},
    }
    imported = client.post("/api/policy/history/import", json={"versions": [
        {"version": version, "policy": {**legacy, "version": version}, "summary": f"v{version}"}
        for version in (1, 2, 3)
    ]})
    assert imported.status_code == 200
    assert imported.json()["imported_versions"] == [1, 2, 3]
    history = client.get("/api/policy/history").json()["versions"]
    assert {item["version"] for item in history} == {1, 2, 3, 4}
    restored = client.post("/api/policy/restore", json={"version": 2}).json()["policy"]
    assert restored["version"] == 5
    assert restored["limits"]["questions_per_message"] == 5


def test_policy_tester_enforces_channel_question_bank_and_question_limit(client):
    policy = client.get("/api/policy").json()["policy"]

    no_wa = copy.deepcopy(policy)
    no_wa["channels"]["whatsapp"] = False
    r = client.post("/api/policy/test", json={
        "channel": "whatsapp",
        "message": "Do you already have a domain?",
        "policy": no_wa,
    })
    assert r.status_code == 200
    assert r.json()["verdict"] == "blocked"
    assert r.json()["rule"] == "channel_disabled"

    no_domain = copy.deepcopy(policy)
    no_domain["question_bank"]["domain_hosting"] = "never"
    r = client.post("/api/policy/test", json={
        "channel": "whatsapp",
        "message": "Do you already have a domain?",
        "policy": no_domain,
    })
    assert r.status_code == 200
    assert r.json()["verdict"] == "blocked"
    assert r.json()["rule"] == "question_bank"

    one_q = copy.deepcopy(policy)
    one_q["limits"]["questions_per_message"] = 1
    r = client.post("/api/policy/test", json={
        "channel": "whatsapp",
        "message": "Do you already have a domain? How many pages?",
        "policy": one_q,
    })
    assert r.status_code == 200
    assert r.json()["verdict"] == "blocked"
    assert r.json()["rule"] == "question_limit"

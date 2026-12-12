from __future__ import annotations

from sqlalchemy import select

from app import db as dbmod
from app.models import Client, GmailConnection, GmailMessage, InboxNotification, Project, User
from app.services.gmail import WORK_QUERY, is_client_work_message, list_messages, list_notifications


def test_gmail_sync_only_matches_briefready_subject():
    assert WORK_QUERY == "subject:BriefReady"
    assert is_client_work_message({"subject": "BriefReady: Salon website", "plaintextBody": "Hi"}) is True
    assert is_client_work_message({"subject": "Re: [BriefReady] Project inquiry", "plaintextBody": ""}) is True
    assert is_client_work_message({"subject": "Weekly newsletter", "plaintextBody": "Looking for a freelance client"}) is False
    assert is_client_work_message({"subject": "Client invoice", "snippet": "briefready"}) is False


def test_list_messages_only_returns_emails_matching_project_settings(client):
    assert client.get("/api/policy").status_code == 200
    gen = dbmod.get_db()
    db = next(gen)
    user = db.scalar(select(User).where(User.email == "local@briefready.dev"))
    assert user is not None
    c = Client(owner_id=user.id, name="Priya", contact_email="02nomailid@gmail.com")
    db.add(c)
    db.flush()
    p = Project(owner_id=user.id, client_id=c.id, name="Salon website", channel="gmail", thread_subject="BriefReady: Salon website")
    conn = GmailConnection(
        owner_id=user.id,
        account_email="me@gmail.com",
        access_token_ciphertext="x",
        refresh_token_ciphertext="y",
    )
    db.add_all([p, conn])
    db.flush()
    m1 = GmailMessage(
        owner_id=user.id, connection_id=conn.id, provider_message_id="m1", thread_id="t1",
        direction="inbound", sender="Priya <02nomailid@gmail.com>", recipients=["me@gmail.com"],
        subject="BriefReady: Salon website", snippet="hi", body_text="hi",
    )
    m2 = GmailMessage(
        owner_id=user.id, connection_id=conn.id, provider_message_id="m2", thread_id="t1",
        direction="outbound", sender="me@gmail.com", recipients=["02nomailid@gmail.com"],
        subject="Re: BriefReady: Salon website", snippet="reply", body_text="reply",
    )
    m3 = GmailMessage(
        owner_id=user.id, connection_id=conn.id, provider_message_id="m3", thread_id="t2",
        direction="inbound", sender="other@example.com", recipients=["me@gmail.com"],
        subject="BriefReady: Other project", snippet="other", body_text="other",
    )
    db.add_all([m1, m2, m3])
    db.flush()
    db.add_all([
        InboxNotification(owner_id=user.id, gmail_message_id=m1.id, title="From Priya", preview="hi"),
        InboxNotification(owner_id=user.id, gmail_message_id=m3.id, title="From Other", preview="other"),
    ])
    db.commit()

    msgs = list_messages(db, user)
    assert set(m["provider_message_id"] for m in msgs) == {"m1", "m2"}
    notifs = list_notifications(db, user, unread=False)
    assert notifs["unread_count"] == 1
    assert [n["gmail_message_id"] for n in notifs["items"]] == [m1.id]
    gen.close()

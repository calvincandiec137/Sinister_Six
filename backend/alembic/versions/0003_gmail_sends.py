"""Reviewed Gmail send attempts and MCP approval continuations.

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa


revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gmail_sends",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("connection_id", sa.Integer(), nullable=False),
        sa.Column("source_message_id", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=64), nullable=False),
        sa.Column("recipient", sa.String(length=500), nullable=False),
        sa.Column("subject", sa.String(length=1000), nullable=False),
        sa.Column("body_text", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("provider_request_state", sa.Text(), nullable=True),
        sa.Column("elicitation", sa.JSON(), nullable=True),
        sa.Column("provider_message_id", sa.String(length=255), nullable=True),
        sa.Column("provider_thread_id", sa.String(length=255), nullable=True),
        sa.Column("error_code", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["connection_id"], ["gmail_connections.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_message_id"], ["gmail_messages.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("owner_id", "idempotency_key", name="uq_gmail_send_idempotency"),
    )
    op.create_index("ix_gmail_sends_owner_id", "gmail_sends", ["owner_id"])
    op.create_index("ix_gmail_sends_connection_id", "gmail_sends", ["connection_id"])
    op.create_index("ix_gmail_sends_source_message_id", "gmail_sends", ["source_message_id"])


def downgrade() -> None:
    op.drop_table("gmail_sends")

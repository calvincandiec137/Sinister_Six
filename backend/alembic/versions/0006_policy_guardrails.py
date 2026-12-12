"""Persist policy versions and policy-controlled agent run logs.

Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa


revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "policy_settings" not in existing:
        op.create_table(
            "policy_settings",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("owner_id", sa.Integer(), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("policy", sa.JSON(), nullable=False),
            sa.Column("legacy_daily_cap", sa.Integer(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("owner_id"),
        )
        op.create_index("ix_policy_settings_owner_id", "policy_settings", ["owner_id"], unique=True)

    if "policy_versions" not in existing:
        op.create_table(
            "policy_versions",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("owner_id", sa.Integer(), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("policy", sa.JSON(), nullable=False),
            sa.Column("legacy_daily_cap", sa.Integer(), nullable=False),
            sa.Column("summary", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("owner_id", "version", name="uq_policy_owner_version"),
        )
        op.create_index("ix_policy_versions_owner_id", "policy_versions", ["owner_id"], unique=False)

    if "policy_agent_logs" not in existing:
        op.create_table(
            "policy_agent_logs",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("owner_id", sa.Integer(), nullable=False),
            sa.Column("client_id", sa.String(length=120), nullable=False),
            sa.Column("channel", sa.String(length=20), nullable=False),
            sa.Column("policy_version", sa.Integer(), nullable=False),
            sa.Column("draft", sa.Text(), nullable=False),
            sa.Column("verdict", sa.String(length=30), nullable=False),
            sa.Column("rule", sa.String(length=30), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False),
            sa.Column("send_after", sa.DateTime(timezone=True), nullable=True),
            sa.Column("followups_sent", sa.Integer(), nullable=False),
            sa.Column("details", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_policy_agent_logs_owner_id", "policy_agent_logs", ["owner_id"], unique=False)
        op.create_index("ix_policy_agent_logs_client_id", "policy_agent_logs", ["client_id"], unique=False)
        op.create_index("ix_policy_agent_logs_created_at", "policy_agent_logs", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_policy_agent_logs_created_at", table_name="policy_agent_logs")
    op.drop_index("ix_policy_agent_logs_client_id", table_name="policy_agent_logs")
    op.drop_index("ix_policy_agent_logs_owner_id", table_name="policy_agent_logs")
    op.drop_table("policy_agent_logs")
    op.drop_index("ix_policy_versions_owner_id", table_name="policy_versions")
    op.drop_table("policy_versions")
    op.drop_index("ix_policy_settings_owner_id", table_name="policy_settings")
    op.drop_table("policy_settings")

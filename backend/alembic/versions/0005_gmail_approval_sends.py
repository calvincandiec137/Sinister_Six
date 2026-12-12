"""Allow approved Gmail project drafts to be sent from the approval queue.

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa


revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("gmail_sends") as batch_op:
        batch_op.alter_column("source_message_id", existing_type=sa.Integer(), nullable=True)
        batch_op.add_column(sa.Column("approval_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key("fk_gmail_sends_approval_id_approvals", "approvals",
                                    ["approval_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_gmail_sends_approval_id", "gmail_sends", ["approval_id"])


def downgrade() -> None:
    op.drop_index("ix_gmail_sends_approval_id", table_name="gmail_sends")
    with op.batch_alter_table("gmail_sends") as batch_op:
        batch_op.drop_constraint("fk_gmail_sends_approval_id_approvals", type_="foreignkey")
        batch_op.drop_column("approval_id")
        batch_op.alter_column("source_message_id", existing_type=sa.Integer(), nullable=False)

"""Link imported Gmail messages to the client request created from them.

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("gmail_messages") as batch_op:
        batch_op.add_column(sa.Column("project_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key("fk_gmail_messages_project_id_projects", "projects",
                                    ["project_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_gmail_messages_project_id", "gmail_messages", ["project_id"])


def downgrade() -> None:
    op.drop_index("ix_gmail_messages_project_id", table_name="gmail_messages")
    with op.batch_alter_table("gmail_messages") as batch_op:
        batch_op.drop_constraint("fk_gmail_messages_project_id_projects", type_="foreignkey")
        batch_op.drop_column("project_id")

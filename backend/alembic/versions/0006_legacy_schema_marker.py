"""Compatibility marker for databases stamped at the legacy 0006 revision.

The schema represented by this revision is already present in existing databases.
Keeping the revision in the graph lets Alembic continue from those databases;
new databases reach it after the initial schema migration.
"""
from alembic import op  # noqa: F401


revision = "0006"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

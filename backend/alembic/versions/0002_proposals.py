"""proposal builder: brief approvals, proposals, proposal tasks

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-17
"""
from alembic import op
import sqlalchemy as sa


revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'brief_approvals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('brief_version', sa.Integer(), nullable=False),
        sa.Column('fingerprint', sa.String(length=64), nullable=False),
        sa.Column('snapshot', sa.JSON(), nullable=False),
        sa.Column('approved_by', sa.Integer(), nullable=True),
        sa.Column('approved_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['approved_by'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('brief_approvals', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_brief_approvals_project_id'), ['project_id'], unique=False)

    op.create_table(
        'proposals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('hourly_rate', sa.String(length=32), nullable=True),
        sa.Column('hours_per_day', sa.String(length=32), nullable=False),
        sa.Column('workdays', sa.JSON(), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=True),
        sa.Column('deadline_date', sa.Date(), nullable=True),
        sa.Column('confirmed_features', sa.JSON(), nullable=False),
        sa.Column('components', sa.JSON(), nullable=False),
        sa.Column('component_renames', sa.JSON(), nullable=False),
        sa.Column('custom_components', sa.JSON(), nullable=False),
        sa.Column('suppressed_keys', sa.JSON(), nullable=False),
        sa.Column('brief_version', sa.Integer(), nullable=True),
        sa.Column('fingerprint', sa.String(length=64), nullable=True),
        sa.Column('snapshot', sa.JSON(), nullable=True),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('generated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('proposals', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_proposals_project_id'), ['project_id'], unique=True)

    op.create_table(
        'proposal_tasks',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('proposal_id', sa.Integer(), nullable=False),
        sa.Column('key', sa.String(length=300), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('component', sa.String(length=120), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('source_kind', sa.String(length=20), nullable=False),
        sa.Column('source_decision_id', sa.String(length=60), nullable=True),
        sa.Column('source_label', sa.String(length=200), nullable=True),
        sa.Column('source_quote', sa.Text(), nullable=True),
        sa.Column('base_hours', sa.String(length=32), nullable=False),
        sa.Column('complexity', sa.String(length=10), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('hours', sa.String(length=32), nullable=False),
        sa.Column('is_manually_edited', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['proposal_id'], ['proposals.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('proposal_id', 'key', name='uq_proposal_task_key'),
    )
    with op.batch_alter_table('proposal_tasks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_proposal_tasks_proposal_id'), ['proposal_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('proposal_tasks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_proposal_tasks_proposal_id'))
    op.drop_table('proposal_tasks')
    with op.batch_alter_table('proposals', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_proposals_project_id'))
    op.drop_table('proposals')
    with op.batch_alter_table('brief_approvals', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_brief_approvals_project_id'))
    op.drop_table('brief_approvals')

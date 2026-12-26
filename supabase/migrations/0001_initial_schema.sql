-- ============================================================================
-- Stellar SME Ops — Initial Supabase Schema (MVP)
-- Off-chain application metadata, evidence references, and analytics projections.
-- Authoritative escrow custody and settlement live on-chain in Soroban.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Organizations (SME workspaces)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  base_currency text not null default 'USD',
  stellar_treasury_address text,
  created_at timestamptz not null default now()
);

-- 2. Organization members (links Supabase Auth users to org & role)
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'finance_admin', 'approver', 'viewer')),
  wallet_address text,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

-- 3. Counterparties (vendors / contractors)
create table if not exists public.counterparties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  email text,
  stellar_address text not null,
  category text not null default 'Services',
  created_at timestamptz not null default now()
);

-- 4. Escrows (mirrors on-chain Escrow state + off-chain labels)
create table if not exists public.escrows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  counterparty_id uuid references public.counterparties(id) on delete set null,
  contract_id text not null,
  on_chain_escrow_id bigint,
  title text not null,
  description text,
  buyer_address text not null,
  vendor_address text not null,
  arbiter_address text,
  token_address text not null,
  token_symbol text not null default 'XLM',
  total_stroops numeric(38, 0) not null check (total_stroops >= 0),
  released_stroops numeric(38, 0) not null default 0 check (released_stroops >= 0),
  refunded_stroops numeric(38, 0) not null default 0 check (refunded_stroops >= 0),
  status text not null check (status in (
    'draft', 'created', 'funded', 'disputed', 'completed', 'closed'
  )),
  tx_hash_create text,
  tx_hash_fund text,
  last_synced_ledger bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contract_id, on_chain_escrow_id)
);

-- 5. Milestones (submission, review, evidence metadata & settlement refs)
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  escrow_id uuid not null references public.escrows(id) on delete cascade,
  on_chain_index int not null check (on_chain_index >= 0),
  title text not null,
  description text,
  amount_stroops numeric(38, 0) not null check (amount_stroops > 0),
  due_date timestamptz not null,
  status text not null check (status in (
    'pending', 'submitted', 'approved', 'released', 'disputed', 'refunded'
  )),
  evidence_sha256 text,
  evidence_storage_path text,
  submission_note text,
  rejection_reason text,
  rejection_count int not null default 0 check (rejection_count >= 0),
  dispute_reason text,
  disputed_by_address text,
  resolution_note text,
  submitted_at timestamptz,
  approved_at timestamptz,
  settled_at timestamptz,
  last_tx_hash text,
  unique (escrow_id, on_chain_index)
);

-- 6. Ledger Events (idempotent on-chain event log powering analytics)
create table if not exists public.ledger_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  escrow_id uuid references public.escrows(id) on delete set null,
  milestone_id uuid references public.milestones(id) on delete set null,
  contract_id text not null,
  event_type text not null check (event_type in (
    'escrow_created', 'escrow_funded', 'milestone_submitted',
    'milestone_approved', 'milestone_rejected', 'milestone_released',
    'milestone_refunded', 'dispute_raised', 'dispute_resolved'
  )),
  actor_address text not null,
  amount_stroops numeric(38, 0),
  token_symbol text,
  ledger_sequence bigint not null,
  tx_hash text not null,
  event_index int not null default 0,
  occurred_at timestamptz not null,
  unique (tx_hash, event_index)
);

-- 7. Sync State cursor
create table if not exists public.sync_state (
  contract_id text primary key,
  last_ledger bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_org_members_user on public.organization_members(user_id);
create index if not exists idx_escrows_org on public.escrows(organization_id);
create index if not exists idx_escrows_status on public.escrows(status);
create index if not exists idx_milestones_escrow on public.milestones(escrow_id);
create index if not exists idx_milestones_due on public.milestones(due_date);
create index if not exists idx_ledger_events_org_time on public.ledger_events(organization_id, occurred_at desc);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.counterparties enable row level security;
alter table public.escrows enable row level security;
alter table public.milestones enable row level security;
alter table public.ledger_events enable row level security;
alter table public.sync_state enable row level security;

create or replace function public.is_org_member(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = target_org
      and user_id = auth.uid()
  );
$$;

create policy "org_select_member" on public.organizations
  for select using (public.is_org_member(id));

create policy "org_members_select_member" on public.organization_members
  for select using (public.is_org_member(organization_id));

create policy "counterparties_rw_member" on public.counterparties
  for all using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

create policy "escrows_rw_member" on public.escrows
  for all using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

create policy "milestones_rw_member" on public.milestones
  for all using (
    exists (
      select 1 from public.escrows e
      where e.id = escrow_id and public.is_org_member(e.organization_id)
    )
  )
  with check (
    exists (
      select 1 from public.escrows e
      where e.id = escrow_id and public.is_org_member(e.organization_id)
    )
  );

create policy "ledger_events_select_member" on public.ledger_events
  for select using (public.is_org_member(organization_id));

create policy "ledger_events_insert_member" on public.ledger_events
  for insert with check (public.is_org_member(organization_id));

-- Note: sync_state is managed by server-side/service-role sync job only.

-- ============================================================================
-- Analytics Views (exact integer stroop aggregations)
-- ============================================================================

create or replace view public.v_cashflow_monthly
with (security_invoker = true) as
select
  organization_id,
  date_trunc('month', occurred_at) as month,
  token_symbol,
  sum(case when event_type = 'escrow_funded' then coalesce(amount_stroops, 0) else 0 end) as funded_stroops,
  sum(case when event_type = 'milestone_released' then coalesce(amount_stroops, 0) else 0 end) as released_stroops,
  sum(case when event_type = 'milestone_refunded' then coalesce(amount_stroops, 0) else 0 end) as refunded_stroops
from public.ledger_events
group by organization_id, date_trunc('month', occurred_at), token_symbol;

create or replace view public.v_vendor_spend
with (security_invoker = true) as
select
  e.organization_id,
  e.vendor_address,
  coalesce(c.name, e.vendor_address) as vendor_name,
  coalesce(c.category, 'Uncategorized') as category,
  e.token_symbol,
  sum(e.released_stroops) as released_stroops,
  sum(e.total_stroops) as committed_stroops,
  count(*) as escrow_count
from public.escrows e
left join public.counterparties c on c.id = e.counterparty_id
group by e.organization_id, e.vendor_address, c.name, c.category, e.token_symbol;

-- Storage note: create a private bucket named `escrow-evidence` in Supabase Dashboard
-- with policies restricting object access to organization members.

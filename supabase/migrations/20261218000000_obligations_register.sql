-- Contract obligations register: initial schema
-- One contract -> many clauses -> many obligations. Every obligation points back to the
-- clause (and the exact quote) it came from, and nothing is "live" until a person approves it.

create extension if not exists "pgcrypto";

-- ---------- enums ----------
create type epc_stage as enum (
  'tender', 'award', 'engineering', 'procurement',
  'fabrication', 'construction', 'commissioning', 'billing'
);

create type obligation_type as enum (
  'completion_time', 'milestone', 'liquidated_damages', 'bank_guarantee',
  'advance', 'payment_terms', 'retention', 'price_basis', 'price_variation',
  'owner_supplied_material', 'notice_of_claim', 'variation', 'defect_liability',
  'set_off', 'liability_cap', 'site_handover', 'other'
);

create type obligation_status as enum ('proposed', 'approved', 'rejected', 'edited');

create type contract_party as enum ('contractor', 'owner', 'both');

-- ---------- tables ----------
create table contracts (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  owner_name      text,
  contract_price  numeric(18, 2),          -- in currency units (INR)
  currency        text not null default 'INR',
  loa_date        date,                    -- Letter of Acceptance: most deadlines run from here
  created_at      timestamptz not null default now()
);

-- Raw documents as received (SCC, corrigenda, query replies). Kept so extraction can be re-run.
create table contract_documents (
  id           uuid primary key default gen_random_uuid(),
  contract_id  uuid not null references contracts(id) on delete cascade,
  kind         text not null check (kind in ('conditions', 'corrigendum', 'query_reply', 'other')),
  title        text not null,
  raw_text     text not null,
  issued_on    date,
  created_at   timestamptz not null default now()
);

-- Clauses after parsing. effective_text = original_text with every corrigendum applied.
create table clauses (
  id             uuid primary key default gen_random_uuid(),
  contract_id    uuid not null references contracts(id) on delete cascade,
  ref            text not null,                -- e.g. 'SCC 12.1'
  title          text not null,
  original_text  text not null,
  effective_text text not null,
  amended_by     text[] not null default '{}', -- e.g. {'Corrigendum No. 2'}
  references_refs text[] not null default '{}',-- clauses this one mentions, e.g. {'SCC 12.1'}
  position       int not null,
  unique (contract_id, ref)
);

create table extraction_runs (
  id            uuid primary key default gen_random_uuid(),
  contract_id   uuid not null references contracts(id) on delete cascade,
  extractor     text not null,                 -- 'baseline-rules' | 'llm'
  model         text,                          -- e.g. 'claude-sonnet-5-5'
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  stats         jsonb not null default '{}'::jsonb  -- counts, ungrounded, unclassified clauses, errors
);

create table obligations (
  id                  uuid primary key default gen_random_uuid(),
  contract_id         uuid not null references contracts(id) on delete cascade,
  clause_id           uuid not null references clauses(id) on delete cascade,
  run_id              uuid references extraction_runs(id) on delete set null,
  type                obligation_type not null,
  summary             text not null,                 -- one plain sentence
  obligated_party     contract_party not null,
  owner_stages        epc_stage[] not null default '{}', -- which stages must act on it
  trigger_event       text,                          -- e.g. 'LOA', 'delay event', 'running bill'
  deadline            jsonb,                         -- {"anchor":"LOA","offset":{"days":21}} etc.
  value               jsonb,                         -- {"percent":1,"per":"week","base":"contract_price","cap_percent":10}
  related_refs        text[] not null default '{}',  -- clauses that modify or are modified by this one
  source_quote        text not null,                 -- verbatim span from clauses.effective_text
  grounded            boolean not null default false,-- true if source_quote was found verbatim in the clause
  confidence          numeric(3, 2),
  status              obligation_status not null default 'proposed',
  reviewer            text,
  reviewed_at         timestamptz,
  review_note         text,
  created_at          timestamptz not null default now()
);

create index obligations_contract_idx on obligations (contract_id, status);
create index obligations_clause_idx on obligations (clause_id);

-- Audit trail: every approve / reject / edit is kept.
create table review_events (
  id             uuid primary key default gen_random_uuid(),
  obligation_id  uuid not null references obligations(id) on delete cascade,
  action         text not null check (action in ('approve', 'reject', 'edit', 'reopen')),
  before         jsonb,
  after          jsonb,
  actor          text,
  at             timestamptz not null default now()
);

-- ---------- security ----------
-- RLS on, no policies: only the server (service-role key) can read/write.
-- Add per-user policies when authentication is added.
alter table contracts          enable row level security;
alter table contract_documents enable row level security;
alter table clauses            enable row level security;
alter table extraction_runs    enable row level security;
alter table obligations        enable row level security;
alter table review_events      enable row level security;

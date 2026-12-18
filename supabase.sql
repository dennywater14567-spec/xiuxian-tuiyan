create table if not exists public.xiuxian_store (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz default now()
);
alter table public.xiuxian_store enable row level security;
grant select, insert, update, delete on public.xiuxian_store to service_role;

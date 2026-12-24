-- Only the kitchen transaction role can access the signed-in owner's workspace.
begin;
create table kitchen.personal_workspaces (
  owner_id uuid primary key references kitchen.people(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  workspace jsonb not null check (jsonb_typeof(workspace) = 'object'
    and octet_length(workspace::text) <= 6000000),
  modified timestamptz not null default now()
);
alter table kitchen.personal_workspaces enable row level security;
revoke all on kitchen.personal_workspaces from public, anon, authenticated, marketlist_api;
grant select, insert, update(workspace, revision, modified) on kitchen.personal_workspaces to marketlist_api;
create policy own_workspace on kitchen.personal_workspaces for all to marketlist_api
  using (owner_id = (select kitchen.actor()) and (select kitchen.live_session()))
  with check (owner_id = (select kitchen.actor()) and (select kitchen.live_session()));
commit;

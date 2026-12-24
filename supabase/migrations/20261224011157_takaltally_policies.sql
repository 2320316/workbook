-- No consent is inferred for earlier profiles. The app records only the
-- Terms version and the time the user accepts that version on the server.
create table kitchen.terms_acceptances (
  person uuid not null references kitchen.people(id) on delete cascade,
  version text not null check (length(version) between 1 and 30),
  accepted_at timestamptz not null default now(),
  primary key (person,version)
);
alter table kitchen.terms_acceptances enable row level security;
revoke all on kitchen.terms_acceptances from public, anon, authenticated;
grant select, insert on kitchen.terms_acceptances to marketlist_api;
create policy read_own_terms on kitchen.terms_acceptances for select to marketlist_api
  using (person=kitchen.actor());
create policy accept_own_terms on kitchen.terms_acceptances for insert to marketlist_api
  with check (person=kitchen.actor());

-- A public visitor can file a report without an account. Only the private,
-- rate-limited function may create a case. No grants to Data API clients.
create table kitchen.rights_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('access','correction','deletion','objection','copyright','safety','other')),
  reply_to text not null check (length(reply_to) between 3 and 254),
  message text not null check (length(btrim(message)) between 10 and 1800),
  created timestamptz not null default now(),
  resolved timestamptz
);
create index rights_created on kitchen.rights_requests(created desc);
create index rights_resolved on kitchen.rights_requests(resolved) where resolved is not null;
alter table kitchen.rights_requests enable row level security;
revoke all on kitchen.rights_requests from public, anon, authenticated;
grant select, update(resolved) on kitchen.rights_requests to marketlist_api;
create policy review_requests on kitchen.rights_requests for select to marketlist_api
  using (kitchen.staff());
create policy close_request on kitchen.rights_requests for update to marketlist_api
  using (kitchen.staff() and resolved is null)
  with check (kitchen.staff() and resolved is not null);
create function kitchen.submit_request(category text,mailbox text,details text) returns uuid
language plpgsql security definer set search_path='' as $$
declare reference uuid;
begin
  perform pg_advisory_xact_lock(4135822);
  if (select count(*) from kitchen.rights_requests where created>now()-interval '1 hour')>=100 then
    return null;
  end if;
  -- Avoid revealing anyone else's submission history. Identical recent
  -- submissions return the same reference, never the content of another case.
  select id into reference from kitchen.rights_requests where created>now()-interval '10 minutes'
    and kind=category and reply_to=mailbox and message=details and resolved is null limit 1;
  if found then return reference; end if;
  insert into kitchen.rights_requests(kind,reply_to,message) values(category,mailbox,details)
    returning id into reference;
  return reference;
end $$;
revoke all on function kitchen.submit_request(text,text,text) from public, anon, authenticated;
grant execute on function kitchen.submit_request(text,text,text) to marketlist_api;

-- Retain only closed cases for a limited follow-up period. The database
-- owner runs this through the existing daily maintenance schedule.
create function kitchen.expire_resolved_requests() returns void
language sql security definer set search_path='' as $$
  delete from kitchen.rights_requests where resolved < now()-interval '90 days'
$$;
revoke all on function kitchen.expire_resolved_requests() from public, anon, authenticated;

-- Keep this schema out of the Supabase Data API. The Edge Function uses
-- exactly this unprivileged role, never postgres or a browser connection.
begin;
create role marketlist_api nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant marketlist_api to postgres;
create schema kitchen;
revoke all on schema kitchen from public, anon, authenticated;
grant usage on schema kitchen to marketlist_api;
set local search_path = kitchen, pg_catalog;

create table people (
 id uuid primary key,
 auth_id uuid unique references auth.users(id) on delete cascade,
 email text, guest boolean not null,
 check ((guest and auth_id is null and email is null) or (not guest and auth_id is not null and auth_id=id)),
 state text not null default 'active' check (state in ('active','suspended','deleting')),
 created timestamptz not null default now()
);
create table guest_keys (
 digest text primary key, person uuid unique not null references people(id) on delete cascade,
 expires timestamptz not null default now()+interval '7 days'
);
create index guest_expiry on guest_keys(expires);
create index people_created on people(created);
create table administrators (
 id uuid primary key references people(id) on delete restrict,
 appointed timestamptz not null default now()
);
create table teams (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(btrim(title)) between 1 and 90),
 owner_id uuid not null references people(id) on delete restrict,
 menu jsonb not null check(jsonb_typeof(menu)='object' and octet_length(menu::text) <= 1800000),
 revision integer not null default 1,
 paused boolean not null default false, expires timestamptz,
 created timestamptz not null default now(), modified timestamptz not null default now()
);
create index teams_owner on teams(owner_id);
create table members (
 team uuid not null references teams on delete cascade,
 person uuid not null references people on delete cascade,
 nickname text not null check(length(trim(nickname)) between 1 and 48),
 access text not null check(access in ('editor','shopper','viewer')),
 primary key(team,person)
);
create index memberships on members(person);
create table invitations (
 digest text primary key, team uuid not null references teams on delete cascade,
 access text not null check(access in ('editor','shopper','viewer')),
 expires timestamptz not null default (now()+ interval '30 minutes')
);
create index invitations_by_team on invitations(team);
create table audit (
 id bigint generated always as identity primary key, actor uuid not null,
 action text not null, target text not null, reason text not null check(length(trim(reason))>=4),
 happened timestamptz not null default now()
);
-- Only the Edge Function can establish an identity. The browser holds
-- a separate random guest credential, never a caller-supplied profile ID.
create function new_guest(secret text) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := gen_random_uuid();
begin
 perform pg_advisory_xact_lock(4135821);
 if (select count(*) from kitchen.people where guest and created>now()-interval '1 hour')>=120 then return null; end if;
 insert into kitchen.people(id,guest) values(uid,true);
 insert into kitchen.guest_keys(digest,person) values(secret,uid);
 return uid;
end $$;
create function guest_for(secret text) returns uuid language sql stable security definer set search_path='' as $$
 select person from kitchen.guest_keys where digest=secret and expires>now()
$$;
create function end_guest(secret text) returns void language sql security definer set search_path='' as $$
 update kitchen.guest_keys set expires=now() where digest=secret
$$;
-- Run daily as the database owner. Sign-out revokes credentials immediately.
create function expire_guests() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from kitchen.invitations where expires<=now();
 delete from kitchen.teams where expires<=now();
 delete from kitchen.people p using kitchen.guest_keys k
 where p.guest and p.id=k.person and k.expires<=now()
 and not exists(select 1 from kitchen.teams t where t.owner_id=p.id);
end $$;
-- No writable user metadata participates in authorization.
create function actor() returns uuid language sql stable as $$
 select nullif(current_setting('kitchen.actor',true),'')::uuid
$$;
create function live_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.user_id=kitchen.actor() and
 s.id=nullif(current_setting('kitchen.sid',true),'')::uuid)
$$;
create function is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from kitchen.administrators a join kitchen.people p on a.id=p.id
   where a.id=kitchen.actor() and p.state='active' and not p.guest)
$$;
create function staff() returns boolean language sql stable as $$
 select kitchen.is_admin() and coalesce(current_setting('kitchen.elevated',true)='yes',false)
$$;
create function rank_for(tid uuid) returns text language sql stable security definer set search_path='' as $$
 select case when t.owner_id=kitchen.actor() then 'owner' else m.access end
 from kitchen.teams t left join kitchen.members m on m.team=t.id and m.person=kitchen.actor()
 where t.id=tid and not t.paused and (t.expires is null or t.expires>now())
$$;
-- Consuming an invite and enrolling the caller is atomic. Neither a GET
-- nor a link preview can consume it. A second redemption finds no row.
create function redeem(invite text, display_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare picked kitchen.invitations;
begin
 delete from kitchen.invitations where digest=invite and expires>now() returning * into picked;
 if not found or not exists (select 1 from kitchen.teams t where t.id=picked.team
   and t.owner_id<>kitchen.actor() and not t.paused and (t.expires is null or t.expires>now()) for update)
   or not exists(select 1 from kitchen.people p where p.id=kitchen.actor() and p.state='active')
   or exists(select 1 from kitchen.members m where m.team=picked.team and m.person=kitchen.actor())
 then return null; end if;
 insert into kitchen.members(team,person,nickname,access) values (picked.team,kitchen.actor(),display_name,picked.access);
 return picked.team;
end $$;
-- Appointment is a database-owner operation only. Enroll MFA first.
create function appoint(uid uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users u join auth.mfa_factors f on u.id=f.user_id
 join kitchen.people p on p.id=u.id where u.id=uid and not p.guest and p.state='active'
 and u.email_confirmed_at is not null and f.factor_type='totp' and f.status='verified')
 then raise exception 'Confirmed account with verified TOTP required'; end if;
 insert into kitchen.administrators(id) values(uid);
 insert into kitchen.audit(actor,action,target,reason) values(uid,'appointed',uid::text,'Database owner appointment');
end $$;
-- A verified user may adopt their own guest-owned team on the same device.
create function recoverable(secret text) returns table(id uuid,title text) language sql stable security definer set search_path='' as $$
 select t.id,t.title from kitchen.teams t join kitchen.people p on t.owner_id=p.id
 where t.owner_id=kitchen.guest_for(secret) and t.expires>now() and not t.paused and p.state='active'
$$;
create function adopt(tid uuid,secret text) returns boolean language plpgsql security definer set search_path='' as $$
declare prev uuid := kitchen.guest_for(secret);
begin
 if not exists(select 1 from kitchen.people where id=kitchen.actor() and not guest and state='active')
 or not exists(select 1 from kitchen.people where id=prev and guest and state='active')
 then return false; end if;
 update kitchen.teams set owner_id=kitchen.actor(),expires=null,revision=revision+1
 where id=tid and owner_id=prev and expires>now() and not paused;
 if not found then return false; end if;
 delete from kitchen.members where team=tid and person=kitchen.actor();
 return true;
end $$;
create function protected(uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from kitchen.administrators where id=uid)
$$;
revoke all on all functions in schema kitchen from public, anon, authenticated;
grant execute on function new_guest(text),guest_for(text),end_guest(text),recoverable(text),adopt(uuid,text),actor(),live_session(),is_admin(),staff(),rank_for(uuid),redeem(text,text),protected(uuid) to marketlist_api;

alter table guest_keys enable row level security;
alter table people enable row level security;
alter table administrators enable row level security;
alter table members enable row level security;
alter table teams enable row level security;
alter table invitations enable row level security;
alter table audit enable row level security;
revoke all on all tables in schema kitchen from public, anon, authenticated;
grant select, insert, delete, update(email,state) on people to marketlist_api;
grant select,insert,update,delete on teams to marketlist_api;
grant select,update,delete on members to marketlist_api;
grant select,insert,delete on invitations to marketlist_api;
grant select,insert on audit to marketlist_api;
create policy people_read on people for select to marketlist_api using(id=actor() or staff());
create policy people_add on people for insert to marketlist_api with check(id=actor() and state='active');
create policy people_sync on people for update to marketlist_api using(id=actor() and state='active') with check(id=actor() and state='active');
create policy moderate on people for update to marketlist_api using(staff() and not protected(id)) with check(staff() and not protected(id));
create policy guest_remove on people for delete to marketlist_api using(staff() and guest and not protected(id));
create policy team_read on teams for select to marketlist_api using(staff() or rank_for(id) is not null);
create policy team_create on teams for insert to marketlist_api with check(owner_id=actor());
create policy team_change on teams for update to marketlist_api using(staff() or rank_for(id) in ('owner','editor','shopper')) with check(staff() or rank_for(id) in ('owner','editor','shopper'));
create policy team_remove on teams for delete to marketlist_api using(staff() or rank_for(id)='owner');
create policy roster on members for select to marketlist_api using(staff() or rank_for(team)='owner' or person=actor());
create policy rank_change on members for update to marketlist_api using(rank_for(team)='owner') with check(rank_for(team)='owner');
create policy revoke_access on members for delete to marketlist_api using(rank_for(team)='owner' or person=actor());
create policy invite_owner on invitations for all to marketlist_api using(rank_for(team)='owner') with check(rank_for(team)='owner');
create policy audit_read on audit for select to marketlist_api using(staff());
create policy audit_write on audit for insert to marketlist_api with check(staff() and actor=kitchen.actor());
commit;

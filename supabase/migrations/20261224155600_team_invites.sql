begin;
alter table kitchen.invitations
  add column seats integer not null default 1 check (seats between 1 and 100),
  add column used integer not null default 0 check (used between 0 and seats),
  add column approval boolean not null default false;
create table kitchen.join_requests (
  invite text not null references kitchen.invitations(digest) on delete cascade,
  person uuid not null references kitchen.people(id) on delete cascade,
  nickname text not null check (length(trim(nickname)) between 1 and 48),
  primary key(invite,person)
);
create index join_requests_person on kitchen.join_requests(person);
alter table kitchen.join_requests enable row level security;
revoke all on kitchen.join_requests from public,anon,authenticated,marketlist_api;
grant select on kitchen.join_requests to marketlist_api;
create policy owner_requests on kitchen.join_requests for select to marketlist_api
 using (exists(select 1 from kitchen.invitations i where i.digest=invite and kitchen.rank_for(i.team)='owner'));

-- The private API receives only a digest. Previewing never enrolls or reserves a seat.
create function kitchen.invite_preview(secret text)
 returns table(title text,access text,expires timestamptz,approval boolean)
 language sql stable security definer set search_path='' as $$
 select t.title,i.access,least(i.expires,t.expires),i.approval
 from kitchen.invitations i join kitchen.teams t on t.id=i.team
 where i.digest=secret and i.expires>now() and not t.paused and (t.expires is null or t.expires>now())
 and i.used+(select count(*) from kitchen.join_requests r where r.invite=i.digest)<i.seats
$$;

-- Lock the team before its invitation to follow the same order as revoke and approve.
create or replace function kitchen.redeem(invite text,display_name text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare picked kitchen.invitations; tid uuid;
begin
 select t.id into tid from kitchen.teams t join kitchen.invitations i on i.team=t.id
 where i.digest=$1 and t.owner_id<>kitchen.actor() and not t.paused
 and (t.expires is null or t.expires>now()) for update of t;
 if not found or not exists(select 1 from kitchen.people p where p.id=kitchen.actor() and p.state='active')
 or exists(select 1 from kitchen.members m where m.team=tid and m.person=kitchen.actor()) then return null; end if;
 select * into picked from kitchen.invitations i where i.digest=$1 and i.team=tid and i.expires>now() for update;
 if not found or picked.used+(select count(*) from kitchen.join_requests r where r.invite=$1)>=picked.seats
 then return null; end if;
 if picked.approval then
   insert into kitchen.join_requests values ($1,kitchen.actor(),display_name) on conflict do nothing;
   if not found then return null; end if;
 else
   insert into kitchen.members(team,person,nickname,access) values(tid,kitchen.actor(),display_name,picked.access);
   if picked.seats=1 then delete from kitchen.invitations i where i.digest=$1;
   else update kitchen.invitations i set used=used+1 where i.digest=$1; end if;
 end if;
 return tid;
end $$;

create function kitchen.resolve_join(tid uuid,secret text,applicant uuid,accept boolean)
 returns boolean language plpgsql security definer set search_path='' as $$
declare picked kitchen.invitations; display_name text;
begin
 if kitchen.rank_for(tid) is distinct from 'owner' then return false; end if;
 select * into picked from kitchen.invitations i where i.team=tid and i.digest=secret
 and i.approval and i.expires>now() and i.used<i.seats for update;
 if not found then return false; end if;
 delete from kitchen.join_requests r where r.invite=secret and r.person=applicant returning nickname into display_name;
 if not found then return false; end if;
 if accept then
   if not exists(select 1 from kitchen.people where id=applicant and state='active')
      or kitchen.rank_for(tid) is distinct from 'owner' or applicant=kitchen.actor() then return false; end if;
   insert into kitchen.members(team,person,nickname,access) values(tid,applicant,display_name,picked.access)
   on conflict do nothing;
   if found then update kitchen.invitations set used=used+1 where digest=secret; end if;
 end if;
 return true;
end $$;
revoke all on function kitchen.invite_preview(text), kitchen.resolve_join(uuid,text,uuid,boolean), kitchen.redeem(text,text) from public,anon,authenticated;
grant execute on function kitchen.invite_preview(text), kitchen.resolve_join(uuid,text,uuid,boolean), kitchen.redeem(text,text) to marketlist_api;
commit;

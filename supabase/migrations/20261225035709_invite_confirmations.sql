-- Tie a join to its invitation even when the one-use link is consumed.
-- This private reference is never the raw link and disappears with the membership.
alter table kitchen.members add column invitation_digest text;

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
   insert into kitchen.members(team,person,nickname,access,invitation_digest) values(tid,kitchen.actor(),display_name,picked.access,picked.digest);
   if picked.seats=1 then delete from kitchen.invitations i where i.digest=$1;
   else update kitchen.invitations i set used=used+1 where i.digest=$1; end if;
 end if;
 return tid;
end $$;

create or replace function kitchen.resolve_join(tid uuid,secret text,applicant uuid,accept boolean)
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
   insert into kitchen.members(team,person,nickname,access,invitation_digest) values(tid,applicant,display_name,picked.access,picked.digest)
   on conflict do nothing;
   if found then update kitchen.invitations set used=used+1 where digest=secret; end if;
 end if;
 return true;
end $$;

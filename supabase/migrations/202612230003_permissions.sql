alter function kitchen.actor() set search_path = pg_catalog;
alter function kitchen.staff() set search_path = pg_catalog;
drop policy moderate on kitchen.people;
drop policy people_sync on kitchen.people;
create policy people_change on kitchen.people for update to marketlist_api
 using ((id=kitchen.actor() and state='active') or (kitchen.staff() and not kitchen.protected(id)))
 with check ((id=kitchen.actor() and state='active') or (kitchen.staff() and not kitchen.protected(id)));

-- Supabase Cron runs as the database owner. Guest access expiry is also
-- checked synchronously on every request, independently of this cleanup.
create extension if not exists pg_cron;
select cron.schedule('marketlist-guest-cleanup', '17 19 * * *', 'select kitchen.expire_guests()');

select cron.schedule('takaltally-rights-cleanup', '27 19 * * *', 'select kitchen.expire_resolved_requests()');

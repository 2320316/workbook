const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid);
 create table auth.mfa_factors(user_id uuid,status text,factor_type text);`);
  await db.exec(
    readFileSync(__dirname + '/../supabase/migrations/202612230001_kitchen.sql', 'utf8'),
  );
  await db.exec(
    readFileSync(__dirname + '/../supabase/migrations/202612230003_permissions.sql', 'utf8'),
  );
  await db.exec(
    readFileSync(
      __dirname + '/../supabase/migrations/20261224011157_takaltally_policies.sql',
      'utf8',
    ),
  );
  await db.exec(
    readFileSync(
      __dirname + '/../supabase/migrations/20261224132820_personal_workspaces.sql',
      'utf8',
    ),
  );
  await db.exec(
    readFileSync(__dirname + '/../supabase/migrations/20261224155600_team_invites.sql', 'utf8'),
  );
  await db.exec(
    readFileSync(
      __dirname + '/../supabase/migrations/20261225035709_invite_confirmations.sql',
      'utf8',
    ),
  );
  return db;
}
module.exports = database;
if (require.main === module)
  database()
    .then(async (db) => {
      console.log('Migration OK');
      await db.close();
    })
    .catch((e) => {
      console.error(e.message, e.position, e.detail);
      process.exit(1);
    });

# TakalTally development and operations

[Back to TakalTally](../README.md) · [Kitchen guide](guide.md) · [Live app](https://takaltally.vercel.app/)

## Run locally

For a fresh checkout, clone [ikarusoo/TakalTally](https://github.com/ikarusoo/TakalTally) and enter the project directory.

```sh
git clone https://github.com/ikarusoo/TakalTally.git
cd TakalTally
```

Open [public/index.html](../public/index.html) in a modern browser, or serve the public directory with the following command.

```sh
python3 -m http.server 8080 --directory public
```

Open [localhost on port 8080](http://localhost:8080). The personal planner works without a server. Team features require the hosted API.

## Tests

Use Node.js 24 and npm.

```sh
npm ci
npm test
```

The suite covers costing, local migration, browser workflows, the cookie proxy, team permissions and administration. Database tests use isolated PostgreSQL with mock Auth tables. They do not create or delete real accounts.

## Hosting and operations

The repository root serves public assets and a [Vercel Node function](../api/kitchen.js) at `/api/kitchen`. The function keeps credentials in Secure, HttpOnly host-only cookies, checks the request origin and forwards requests to the Supabase kitchen Edge Function. Only the project URL and publishable key are stored in [server/project.cjs](../server/project.cjs). Set `WORKBOOK_SUPABASE_URL` and `WORKBOOK_SUPABASE_PUBLISHABLE_KEY` together to override them. Use a separate database project for untrusted previews. Never add privileged keys, database passwords or user exports to Git.

The Edge Function checks registered access tokens through Supabase Auth and requires a live session. Guest access uses a high-entropy random credential with only a digest stored in the private schema. The gateway JWT check is disabled for this mixed endpoint. Requests are authenticated inside the function. SQL runs in a transaction with a restricted database role. Each menu write checks a revision. Viewers and shoppers receive only a role-specific subset of the data.

For a fresh Supabase project, apply the SQL files in [supabase/migrations](../supabase/migrations) in order. Run `npm ci` and `npm run prepare:edge` before deploying the kitchen function with the Supabase CLI. Regenerate and deploy the function whenever validation or costing changes. Check the database advisors and confirm the cleanup job is active. Supabase supplies database and privileged Auth credentials only inside the Edge runtime.

### Web Analytics

[The page view loader](../public/analytics.js) runs only on the two production origins. After the visitor chooses **Allow analytics**, it loads the [Vercel HTML script](https://vercel.com/docs/analytics/quickstart) asynchronously from the same site. The planner and team tools work without it. Keep the loader before `teams.js` so it can skip private links before the sign-in flow cleans the URL.

- Only the five public pages are eligible. The planner at `/index.html` counts as `/`. Changing tabs inside a menu does not create more page views.
- The [beforeSend hook](https://vercel.com/docs/analytics/package#beforesend) allows only page views with a fixed page URL. Do not pass menu names, account IDs, team IDs or request contents to the SDK.
- Local files, previews, shared menus, Teams links with a query or fragment, detailed referrers and browsers that signal Global Privacy Control or Do Not Track skip the SDK.
- To check a release, confirm Web Analytics is enabled on the project. In a production browser with analytics allowed, expect one same-origin `/_vercel/insights/view` request per normal page load. Check that the URL excludes parameters and fragments. Use the offline tests for private links. Never paste real tokens into diagnostic reports.

## Account launch checklist

### Email confirmation

Keep both exact redirect URLs on the Supabase Auth allowlist, `https://takaltally.vercel.app/teams.html` and `https://workbook-dusky.vercel.app/teams.html`. Use the official site's Teams URL as the Site URL when configuring the deployment. Always test a callback on the host where the request started. Auth sessions and the short-lived code verifier are bound to that host.

Configure a verified custom SMTP sender before opening signup to external addresses. After testing delivery, set `WORKBOOK_PUBLIC_EMAIL=true` in the production runtime and redeploy to remove the pilot message. This flag controls the notice only. Test signup, confirmation, password login, sign-out, password reset and email links in a separate inbox. Include `{{ .Token }}` in the Supabase magic link template to support entering a code as well as opening the link. Keep email confirmation enabled. Use the browser where the request started to finish the link flow. If the email opens in another tab, return to the original invitation and continue after verification.

### Social sign-in

Register each provider for the Supabase callback `https://zkniojeguhdxpscswfzk.supabase.co/auth/v1/callback`. Configure its credentials in [Supabase Auth](https://supabase.com/dashboard/project/zkniojeguhdxpscswfzk/auth/providers) and enable it only after checking the callback and verified email claim. The gateway reads enabled providers at most once a minute. The account form always shows **Continue with Google**. It reports when Google is unavailable. Other provider buttons appear when enabled.

- [Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple) requires a web Services ID linked to an app with Sign in with Apple, the developer team and key IDs and a client secret. Set a reminder to renew the web secret before it expires. Keep signing keys outside the repository.
- [Google](https://supabase.com/docs/guides/auth/social-login/auth-google) uses a web OAuth client. Set the authorized JavaScript origin to `https://takaltally.vercel.app` and the authorized redirect URI to the Supabase callback above. Store the client ID and secret in Supabase Auth. The Google mark comes from the [official web button assets](https://developers.google.com/identity/branding-guidelines).
- [Microsoft](https://supabase.com/docs/guides/auth/social-login/auth-azure) uses the Azure provider and an email scope.
- For Yahoo, configure a [custom OIDC provider](https://supabase.com/docs/guides/auth/custom-oauth-providers) named `custom:yahoo` with Yahoo discovery and verified email support. If it is absent from the public settings response after setup, set `TAKALTALLY_YAHOO=true` on Vercel only once verified. Remove the flag if the provider is disabled.

Test provider cancellation, login and an invitation round trip in the same tab. The app uses PKCE for social, recovery and email links. It never adopts a session supplied in the URL fragment. A new profile must review the terms before using team or sync features.

### Invitations and share previews

Apply both invitation migrations before deploying the updated function. The owner’s roster associates each new member with the digest of their invitation. The invitation window checks for confirmed members while visible. Serve `/join` through the Vercel rewrite to the static invitation page. The token is a URL fragment, separate from the public social preview. Preview requests expose only the team name, access, expiry and approval setting. Keep the invitation page and main page metadata in sync with their separate 1200 × 630 JPEGs. Test both URLs with a chat crawler.

Run `npm run prepare:qr` after updating either QR library. Commit both files under `public/vendor/` and maintain the license notices. The decoder loads only when scanning. Test camera permission denial, image upload, manual paste and a browser without clipboard access.

### Appoint an administrator

To initialize a platform administrator, register and confirm the account, sign in, open Account, verify an authenticator and privately verify the Account ID with the project owner. The database owner can then run the following SQL with that exact UUID. The app has no appointment privilege. Reload Teams, verify the authenticator again if asked, then open Administration.

```sql
select kitchen.appoint('VERIFIED_ACCOUNT_UUID'::uuid);
```

### Review and moderate records

Administrators can review teams, recipe summaries, profiles and audit events. They can suspend or restore access, pause teams, and confirm deletions with a reason. Administrative reads and actions are logged. A suspended or deleted account loses app access. Account deletion requires resolving owned teams first. An interrupted Auth deletion leaves the account locked for retry. Removing a recipe preserves purchase records and prior snapshots. Deleting a whole team permanently removes its workspace. Require a backup before acting on real records.

### Before a wider rollout

For the pilot the public maintainer handle and private form identify the project. Before broader release, verify the controller’s full public identity and contact details, assign a request handler, review the notices and data retention with local counsel, and test recovery. Keep personal addresses and health information out of shared menus. The current guest limit is 120 new sessions per project per hour, three teams per guest and 40 per registered owner.

## Privacy and request handling

Guest sessions and signup require agreement to the current terms. Existing profiles accept the terms before creating, joining or claiming a team. If registration requires email confirmation, the app records agreement when the user reviews and accepts the terms after signing in. Keep the effective date in the Teams client, API, Edge Function, tests and policy pages consistent. Announce material changes before they take effect. Preserve superseded text in Git. Location permission is optional and separate.

Anyone can submit a private request. The form sends no account cookies. The server limits intake to 100 cases an hour and reuses a receipt for identical submissions within ten minutes. Check **Administration → Requests** daily. Until an administrator is appointed, the project owner can review `kitchen.rights_requests` directly in the private database. No notification email is sent. Verify the requester and record scope before disclosing or deleting data. Reply privately, then mark the case resolved. Resolution does not itself send a reply or change the account. A daily job removes resolved cases after 90 days. Review open cases and audit retention regularly. Never post private requests or credentials to GitHub.

Philippine references include the [Data Privacy Act](https://privacy.gov.ph/data-privacy-act/), the [NPC notice guidance](https://privacy.gov.ph/the-right-to-be-informed/) and the [complaint process](https://privacy.gov.ph/filing-a-complaint/). The hosted pilot is for personal and noncommercial use under the [Vercel Hobby terms](https://vercel.com/legal/terms).

## Compatibility

Keep the existing `WORKBOOK_*` environment variables, `marketlist-v1` and `marketlist-v2` storage keys, `X-Marketlist` request header, cookie names and database role consistent across deployments. See [backup and restore instructions](guide.md#back-up-and-restore-menus).

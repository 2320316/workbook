# TakalTally

A browser-based menu planner and shopping itinerary for any menu. Start with a blank menu, choose a guest count and currency, and add as many sections and recipes as needed. The two optional examples use illustrative prices.

## Try it

Open [TakalTally](https://takaltally.vercel.app/). Try **Pasta night** to see tomatoes and garlic combine across two recipes, or start a blank menu.

The [original address](https://workbook-dusky.vercel.app/) still works. Personal menus and sign-in cookies are separate on each address. In the same browser, use **Files → Export backup** on the old site, then **Open a backup** on the new site. Restoring replaces personal menus there after confirmation. Guest access stays at the address where you started. Registered accounts can sign in at either address.

## Run locally

Open [public/index.html](public/index.html) in a modern browser, or serve the public directory with the following command.

```sh
python3 -m http.server 8080 --directory public
```

Open [localhost on port 8080](http://localhost:8080). The personal planner works without a server. Team features require the hosted API.

## Plan a menu

1. Create a menu. Section names are optional. If you add a recipe first, the app starts a section called Recipes.
2. Enter the original servings and quantities for a recipe. Leave servings to make blank to follow the menu's guest count. Use a fixed quantity when only some guests need the dish.
3. Enter ingredients and their purchase units. For rice at ₱60 per kilo, choose loose sales and a rate of 1 kg at 60. The recipe can still use grams. Enter a blank price when unknown.
4. Save a recipe to the library to reuse it. Each menu keeps its own copies. Duplicating a menu starts with fresh shopping records.
5. Use the TakalTally wordmark to return to all menus. Undo works during the current session.

## Recipe costing, pricing and review

Select a menu, then open **Costing**. Each section's total includes its menu dishes. Click an ingredient's purchase rate to edit the base price or the selected supplier quote. **Print sheets** expands every recipe for printing. **Export CSV** downloads the costing details separately from the shopping CSV. **Set budgets** tracks the value of ingredients used and the cash required for shopping independently.

### Prep yields and production

- Ingredient quantities default to **As bought**. For peeled, trimmed or drained quantities, select **After prep** and enter a yield percentage or two weights in matching units. The required purchase quantity is the scaled usable quantity divided by the yield fraction. For example, 800 g at 80% yield requires 1 kg. Record cooking gains such as water absorption in finished output.
- **Portions & batch size** lets you describe each portion, enter the finished amount and unit for a batch, and choose whole batches or proportional scaling. Fixed servings override the guest multiplier. A 12-piece recipe for 30 people produces 36 pieces in whole batches. The sheet distinguishes the cost per piece made from the cost per piece ordered.
- To reuse a base, create a recipe of type **Shared prep**. For instance, enter 1 L of finished sauce and the ingredients for that batch. In a dish, choose **Use shared prep** and enter the sauce quantity in the original dish recipe. Demand is summed before rounding prep batches. Each dish receives a proportional share of the full prep cost, including surplus. The prep breakdown is already included in dish totals. Unused bases contribute zero. Remove the links before deleting a shared recipe.
- Shared recipes can use other shared recipes. The app rejects circular links. Saving a dish to the recipe library includes copies of its dependencies. Recalling the dish creates independent copies of that prep in the new menu. To share one prep across several dishes, link them to the same recipe in the menu.

### Selling price

**Set up pricing** to quote one menu order. Paid portions default to the guest count. Add labor hours, costs per paid portion, fixed event costs or costs per recipe batch. Enter tax, fees and delivery as costs if applicable. Profit is a planning estimate based on the costs you enter.

The suggested price is the highest of break-even cost, food cost per paid portion divided by the target food share, and production cost per paid portion divided by one minus the margin target. Only entered targets apply. The result rounds up to your chosen increment. Setting a selling price shows the resulting margin, food share and profit. **Save dated quote** keeps the estimate, rates, yields and costs at that time. Incomplete dishes or missing ingredient prices block quotes.

### Plan vs. actual

1. Save the shopping plan before buying, or let the first purchase save it. For old menus with receipts, a reconstructed plan uses current rates and initial stock. Replacing a plan clears its counts and output, keeping all receipts and saved sales quotes.
2. Record purchases in **Shopper**. Receipts are cash spent. The forecast includes the orders still needed.
3. After cooking, confirm actual output for every dish and prep, including extra portions. Record closing stock, net transfers and waste beyond the normal yield loss for every ingredient in its purchase unit.
4. Usage equals opening quantity plus purchases and net transfers, less closing stock. Opening stock and incoming transfers use the entered unit value or frozen plan rate. Purchases use receipt values. Closing stock and outgoing transfers use weighted average cost. Waste is part of usage and is counted once.
5. The review compares actual food cost with the original plan. It splits changes into production volume, usage beyond the standard at actual output, extra waste and unit prices. Added products or incomplete prices prevent a full breakdown. A shopping receipt by itself does not establish consumption.


## Plan shopping

Open **Shopper** to see pack counts, estimated spending and recorded purchases. Open a quantity to see its contributing dishes. Set initial stock using **Price & stock**.

- Set a city or area, or optionally allow a one-time location request. The app opens nearby searches in Google Maps. Search results are candidate stores. Verify availability and prices with the seller.
- Add stops with a location, date, time, duration and note. A store pin is optional. To compare straight-line distances to pinned stores, use the current location button on HTTPS or localhost.
- Assign each ingredient to a stop. Record supplier-specific rates with **Store price**. The base price applies where no quote is entered. Unscheduled lines can be assigned to the nearest pinned store or to the lowest entered quote for each item.
- Search by ingredient or recipe. Choose **Shop here** on a visit to filter the list to its outstanding items. **Clear filters** brings back the full list. The totals, printed list and CSV always cover the full menu.
- Review overlaps and use **Directions** at each stop. Times exclude travel. **Move earlier** swaps two visit slots. A stop with receipts must keep its purchase history.
- Mark a purchase with the actual quantity and amount paid. Partial purchases remain on the list. Menu edits preserve purchases and reveal leftovers. The forecast adds receipts and remaining purchases. Travel is excluded.

## How costs work

Amounts are grouped by ingredient name and compatible units. Weight, volume and count stay separate. A custom unit such as a bunch matches the same unit. Give distinct products different names.

For example, two dishes need 300 ml and 500 ml of milk. The recipe costs total ₱80 at ₱100 per litre. With no stock, the shopper buys one litre for ₱100. With 800 ml on hand, no new purchase is needed. Missing prices are flagged, and the app displays partial subtotals.

## Storage and privacy

The app loads version 1 menus and backups with their existing quantities as bought. New saves use `marketlist-v2` and preserve any original `marketlist-v1` data in the browser. Exporting a new backup includes budgets, quotes, production and stock counts. Older app versions cannot import version 2 backups.

Menus, recipes, stock, supplier quotes and purchases are saved in local storage for the current browser and origin. Team menus use Supabase and stay separate from this browser workspace. File URLs can have different storage behavior across browsers. Use **Files** to export a JSON backup before changing devices, clearing storage or moving from a local copy to a hosted URL. Restoring replaces the workspace after confirmation. The shopping CSV is a report, separate from the full backup.

Current device coordinates stay in memory. A nearby search shares its search area with Google Maps when opened. Manually entered store coordinates and addresses are part of the menu and backup. Keep exported files private.

### Policies and requests

Read the [Privacy Policy](https://takaltally.vercel.app/privacy.html), [cookie and storage notice](https://takaltally.vercel.app/privacy.html#storage), [Terms of Service](https://takaltally.vercel.app/terms.html), [Rights & support](https://takaltally.vercel.app/legal.html) and [software notices](https://takaltally.vercel.app/third-party-notices.txt). **Files → Clear local data** removes only this site's personal workspace and its older recovery copy. Back up before clearing. Downloaded files and team records are separate.

Guest sessions and signup require agreement to the current terms. Existing profiles accept the terms before creating, joining or claiming a team. For confirmation-based signups the durable acceptance is recorded on review after login. Keep the effective date in the Teams client, API, Edge Function, tests and policy pages consistent. Announce material changes before they take effect. Preserve superseded text in Git. Location permission is optional and separate.

Anyone can submit a private request. The form sends no account cookies. The server limits intake to 100 cases an hour and reuses a receipt for identical submissions within ten minutes. Check **Administration → Requests** daily. Until an administrator is appointed, the project owner can review `kitchen.rights_requests` directly in the private database. No notification email is sent. Verify the requester and record scope before disclosing or deleting data. Reply privately, then mark the case resolved. Resolution does not itself send a reply or change the account. A daily job removes resolved cases after 90 days. Review open cases and audit retention regularly. Never post private requests or credentials to GitHub.

Philippine references include the [Data Privacy Act](https://privacy.gov.ph/data-privacy-act/), the [NPC notice guidance](https://privacy.gov.ph/the-right-to-be-informed/) and the [complaint process](https://privacy.gov.ph/filing-a-complaint/). The hosted pilot is for personal and noncommercial use under the [Vercel Hobby terms](https://vercel.com/legal/terms).

## Teams and accounts

Open **Teams** on the hosted site to continue as a guest or sign in. Guests and registered cooks can create teams or join through a single-use, 30-minute invite. The owner can revoke a pending link, change a member’s role or remove them. Each team has one shared menu. Local menus are independent. To seed a team, choose one local menu during creation. The copy includes recipes, ingredient prices, budgets and selling settings. Receipts, private library, itinerary, supplier quotes and stock stay behind.

| Access | Available actions |
| --- | --- |
| Owner | Edit the menu and costing, manage invitations and membership, delete the team |
| Editor | Edit the shared menu, stops, costing and purchases |
| Shopper | See planned stops, outstanding purchases and prices, open maps and record purchases |
| Viewer | Read dishes, ingredient quantities and guest count |
| Platform administrator | Review teams, recipe summaries, app profiles and audit events. Suspend or restore access, pause teams and confirm deletions with a reason |

Guest access is bound to a secure cookie for seven days from creation. Clearing cookies, changing devices or signing out ends that guest’s access. Before expiry, sign in on the same browser and choose **Claim team** for each team you own. A daily Supabase Cron task clears expired temporary teams and invitations. Signing in alone does not copy personal menus. The team editor checks for new versions every 15 seconds while visible. A conflicting change pauses saves. Export a backup before reloading. Shoppers and viewers have a Refresh button.

The menu’s **Ingredient grid** shows one row per purchase product and a column per dish in each section. Quantities are scaled, adjusted for prep loss and converted to the purchase unit. Select a cell to edit the original batch, or select + to use an ingredient in another dish. The regular recipe cards support removal and shared prep. Shopper subtracts available stock and purchases and rounds packs once across all sections.

## Hosting and operations

The repository root serves public assets and a Vercel Node function at /api/kitchen. The function keeps credentials in Secure, HttpOnly host-only cookies, checks the request origin and forwards requests to the Supabase kitchen Edge Function. Only the project URL and publishable key are stored in server/project.cjs. Set WORKBOOK_SUPABASE_URL and WORKBOOK_SUPABASE_PUBLISHABLE_KEY together to override them. Use a separate database project for untrusted previews. Never add privileged keys, database passwords or user exports to Git.

The Edge Function checks registered access tokens through Supabase Auth and requires a live session. Guest access uses a high-entropy random credential with only a digest stored in the private schema. The gateway JWT check is disabled for this mixed endpoint. Requests are authenticated inside the function. SQL runs in a transaction with a restricted database role. Each menu write checks a revision. Viewers and shoppers receive only a role-specific subset of the data.

For a fresh Supabase project, apply the SQL files in supabase/migrations in order. Run npm ci and npm run prepare:edge before deploying the kitchen function with the Supabase CLI. Regenerate and deploy the function whenever validation or costing changes. Check the database advisors and confirm the cleanup job is active. Supabase supplies database and privileged Auth credentials only inside the Edge runtime.

### Account launch checklist

1. The original Auth Site URL is https://workbook-dusky.vercel.app/teams.html. Keep both exact production Teams URLs on the Supabase redirect allowlist, including https://takaltally.vercel.app/teams.html. The gateway requests the current production host during registration. Supabase falls back to its Site URL if the requested host is unavailable. Both pages scrub confirmation fragments and let the user return to their original site. When deploying a separate project, update the two production hosts and the Site URL. Configure a verified custom SMTP sender before opening signup to external addresses. After testing delivery, set WORKBOOK_PUBLIC_EMAIL=true in the production runtime and redeploy to remove the pilot message. This flag only controls the notice. Test signup, email confirmation, login, sign-out and account recovery on a separate inbox. The current UI supports password sign-in and registration. Self-service password recovery is pending.
2. To initialize a platform administrator, register and confirm the account, sign in, open Account, verify an authenticator and privately verify the Account ID with the project owner. The database owner can then run the following SQL with that exact UUID. The app has no appointment privilege. Reload Teams, verify the authenticator again if asked, then open Administration.

```sql
select kitchen.appoint('VERIFIED_ACCOUNT_UUID'::uuid);
```

3. Administrative reads and actions are logged. A suspended or deleted account loses app access. Account deletion requires resolving owned teams first. An interrupted Auth deletion leaves the account locked for retry. Removing a recipe preserves purchase records and prior snapshots. Deleting a whole team permanently removes its workspace. Require a backup before acting on real records.
4. For the pilot the public maintainer handle and private form identify the project. Before broader release, verify the controller’s full public identity and contact details, assign a request handler, review the notices and data retention with local counsel, and test recovery. Keep personal addresses and health information out of shared menus. The current guest limit is 120 new sessions per project per hour, three teams per guest and 40 per registered owner.

## Tests

Use Node 24 and npm ci, then run npm test. The suite covers costing, local migration, browser workflows, the cookie proxy, team permissions and administration. Database tests use isolated PostgreSQL with mock Auth tables. They do not create or delete real accounts.

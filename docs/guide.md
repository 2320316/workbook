# TakalTally kitchen guide

[Open the planner](https://takaltally.vercel.app/) · [Back to TakalTally](../README.md)

Sign in or create an account to use cloud features. You can also **Continue as guest**. Review what stays on this device and confirm before starting. If someone sent you an invitation, open the link or choose **Scan QR code**. You can use the camera, select a QR image or paste the link.

[Plan a menu](#plan-a-menu) · [Costing](#recipe-costing-pricing-and-review) · [Shopper](#plan-shopping) · [Teams](#teams-and-accounts) · [Backups](#storage-and-privacy)

## Plan a menu

1. Choose **New costing** and create a menu. Section names are optional. If you add a recipe first, the app starts a section called Recipes.
2. Enter the original servings and quantities for a recipe. Leave servings to make blank to follow the menu's guest count. Use a fixed quantity when only some guests need the dish.
3. Enter ingredients and their purchase units. For rice at ₱60 per kilo, choose loose sales and a rate of 1 kg at 60. The recipe can still use grams. Enter a blank price when unknown.
4. Save a recipe to the library to reuse it. Each menu keeps its own copies. Duplicating a menu starts with fresh shopping records.
5. Use the TakalTally wordmark to return to all menus. Undo applies to edits in the selected file during the current session.

### Manage costing files

Returning users with local files open directly on the dashboard. Select a file name to resume work or use **Costing** or **Shopper** for direct access. The **+** in the tab row creates another menu. Close a tab with **×** and reopen it from **All files**. Search, sort, switch between list and grid, or star your frequent files.

Choose **⋯** to rename, duplicate, export or move a costing to Trash. Choose **Open a backup** to import an exported single file as a new costing without replacing your other files. Trash keeps the file until you restore it or confirm permanent deletion. The displayed food cost uses ingredients consumed. Open Shopper for the cash needed to buy packs.

### Sync across devices

1. In **Teams**, sign in with a confirmed email account and review the terms. Guests can continue using personal files locally.
2. Return to **My menus** and select **Cloud sync** or **Files → Cloud sync**. Confirm the account on a private device. Enabling sync merges the whole browser workspace, including Trash and the recipe library, with that account. The limit is 3 MB.
3. Wait for **Cloud synced**. Repeat on the second device using the same account. Changes save locally first and retry when connectivity returns. If both devices edit one file, check for a separate local copy. The **Sync now** action checks immediately.

**Turn off sync** keeps existing cloud and browser copies. Signing out leaves browser copies accessible. Use **Files → Clear local data** after syncing before giving someone else access to the device. Restoring a backup turns off sync to avoid replacing the cloud workspace.

### See ingredients across dishes

The menu’s **Ingredient grid** shows one row per purchase product and a column per dish in each section. Quantities are scaled, adjusted for prep loss and converted to the purchase unit. Select a cell to edit the original batch, or select + to use an ingredient in another dish. The regular recipe cards support removal and shared prep. Shopper subtracts available stock and purchases and rounds packs once across all sections.

## Recipe costing, pricing and review

Select a menu, then open **Costing**. Each section's total includes its menu dishes. Click an ingredient's purchase rate to edit the base price or the selected supplier quote. **Print sheets** expands every recipe for printing. **Export CSV** downloads the costing details separately from the shopping CSV. **Set budgets** tracks the value of ingredients used and the cash required for shopping independently.

### Ingredients used and cash to spend

Amounts are grouped by ingredient name and compatible units. Weight, volume and count stay separate. A custom unit such as a bunch matches the same unit. Give distinct products different names.

For example, two dishes need 300 ml and 500 ml of milk. The recipe costs total ₱80 at ₱100 per litre. With no stock, the shopper buys one litre for ₱100. With 800 ml on hand, no new purchase is needed. Missing prices are flagged, and the app displays partial subtotals.

### Prep yields and production

- Ingredient quantities default to **As bought**. For peeled, trimmed or drained quantities, select **After prep** and enter a yield percentage or two weights in matching units. The required purchase quantity is the scaled usable quantity divided by the yield fraction. For example, 800 g at 80% yield requires 1 kg. Record cooking gains such as water absorption in finished output.
- **Menu → Batching** sets the number of batches for each dish. A four-serving recipe makes ten servings at 2.5 batches. Check the scaled ingredients, food cost and shopping estimate before saving. Clear the number to follow the serving target or guest count again. Shared prep follows the dishes that use it.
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

- In **Where to buy**, set a city or area and choose a store category. The app opens nearby searches in Google Maps. Search results are candidate stores. Verify availability and prices with the seller.
- Add stops with a location, date, time, duration and note. A store pin is optional. To compare straight-line distances to pinned stores, choose **Directions → Use my location**. You can also pick your starting point in Google Maps without sharing GPS with TakalTally.
- Assign each ingredient to a stop. Record supplier-specific rates with **Store price**. The base price applies where no quote is entered. Unscheduled lines can be assigned to the nearest pinned store or to the lowest entered quote for each item.
- Search by ingredient or recipe. Choose **Shop here** on a visit to filter the list to its outstanding items. **Clear filters** brings back the full list. The totals, printed list and CSV always cover the full menu.
- Review overlaps and use **Directions** at each stop. Times exclude travel. **Move earlier** swaps two visit slots. A stop with receipts must keep its purchase history.
- Mark a purchase with the actual quantity and amount paid. Partial purchases remain on the list. Menu edits preserve purchases and reveal leftovers. The forecast adds receipts and remaining purchases. Travel is excluded.

## Teams and accounts

Guest access is available to everyone during the pilot. Email registration is limited to members of the project’s Supabase organization.

Open [Teams](https://takaltally.vercel.app/teams.html) to create a team, join a team or manage an existing one. Guests and account holders can both participate.

1. As the owner, choose **Invite members**, then a role. A single invitation allows one person to join within 30 minutes. Group links last up to 24 hours and support 2 to 100 people. **Approve each request** is on by default for groups. Invites expire with the team if it ends sooner.
2. Choose **Invite**. If the browser allows clipboard access, the link is already copied. Below the QR code you can copy the link again, share it, download the code, regenerate or revoke the invitation. Regenerating replaces the link and QR. Both regeneration and revocation cancel outstanding requests for that invitation. Existing members keep their access.
3. The recipient opens the link or scans the QR, checks the team name and role, then signs in or joins as a guest. Enter a nickname such as Nadine and choose **Join team** or **Request to join**. Opening the link alone leaves the invitation available.
4. Owners can review requests, revoke active links, change roles and remove members under **Members**. Reopen **Shared with me** after approval.

Keep the invitation open to see a checkmark with each new member’s nickname. If approval is enabled, approve the request in that window or in **Members**.

Each team has one shared menu. In **New team**, enter a team name and a separate menu name. Check the number of guests and the currency. Expand **Add a date or sections** to group your recipes. Confirm with **Create team and menu**. Local menus are independent. To start from an existing plan, select **Copy my menu** and choose a personal menu saved in this browser. The copy includes recipes, ingredient prices, budgets and selling settings. Receipts, private library, itinerary, supplier quotes and stock stay behind.

| Access | Available actions |
| --- | --- |
| Owner | Edit the menu and costing, manage invitations and membership, delete the team |
| Editor | Edit the shared menu, stops, costing and purchases |
| Shopper | See planned stops, outstanding purchases and prices, open maps and record purchases |
| Viewer | Read dishes, ingredient quantities and guest count |

### Keep a guest team

Guest access is bound to a secure cookie for seven days from creation. Use the same browser, device and web address to return to a guest team. Clearing cookies or signing out ends guest access. Before expiry, sign in on the same browser and choose **Claim team** for each team you own. The app clears expired temporary teams and invitations daily. Signing in alone does not copy personal menus.

### Work on the same menu

The team editor checks for new versions every 15 seconds while visible. A conflicting change pauses saves. Export a backup before reloading. Shoppers and viewers have a Refresh button.

## Storage and privacy

Choose **Essential only** to use the app without page view analytics. You can change your choice in **Cookie settings** at the bottom of the page.

TakalTally saves personal menus, recipes, stock, supplier quotes and purchases in your browser. Team menus are stored separately in Supabase. To access a guest team, use the browser and web address where you joined or created it.

Current device coordinates stay in memory. A nearby search shares its search area with Google Maps when opened. Manually entered store coordinates and addresses are part of the menu and backup. Keep exported files private.

### Back up and restore menus

1. Choose **Files → Export backup** to download a JSON file with your personal menus and saved recipes. Keep the file private. A shopping CSV only lists purchases and ingredients.
2. On the device or browser you want to use, choose **Open a backup** on the start screen or in **Files**. Select the JSON file.
3. Check the menu and recipe counts before choosing **Restore backup**. Restoring replaces the personal menus and recipes in that browser. Export a separate backup first if you want to keep them.

### Your data and support

Read the [Privacy Policy](https://takaltally.vercel.app/privacy.html), [cookie and storage notice](https://takaltally.vercel.app/privacy.html#storage), [Terms of Service](https://takaltally.vercel.app/terms.html), [Rights & support](https://takaltally.vercel.app/legal.html) and [software notices](https://takaltally.vercel.app/third-party-notices.txt). **Files → Clear local data** removes only this site's personal workspace and any local recovery copy. Back up before clearing. Downloaded files and team records are separate.

Report account, copyright or safety concerns through the [private request form](https://takaltally.vercel.app/legal.html#contact). Keep personal details and private links out of GitHub issues.

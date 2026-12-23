# Marketlist

A browser-based menu planner and shopping itinerary for any menu. Start with a blank menu, choose a guest count and currency, and add as many sections and recipes as needed. The two optional examples use illustrative prices.

## Try it

Open [Marketlist on Vercel](https://workbook-dusky.vercel.app/). Try **Pasta night** to see tomatoes and garlic combine across two recipes, or start a blank menu.

## Run locally

Open [public/index.html](public/index.html) in a modern browser, or serve the public directory with the following command.

```sh
python3 -m http.server 8080 --directory public
```

Open [localhost on port 8080](http://localhost:8080). No runtime packages, account, spreadsheet connection or API key are required.

## Plan a menu

1. Create a menu. Section names are optional. If you add a recipe first, the app starts a section called Recipes.
2. Enter the original servings and quantities for a recipe. Leave servings to make blank to follow the menu's guest count. Use a fixed quantity when only some guests need the dish.
3. Enter ingredients and their purchase units. For rice at ₱60 per kilo, choose loose sales and a rate of 1 kg at 60. The recipe can still use grams. Enter a blank price when unknown.
4. Save a recipe to the library to reuse it. Each menu keeps its own copies. Duplicating a menu starts with fresh shopping records.
5. Use the Marketlist wordmark to return to all menus. Undo works during the current session.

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

Menus, recipes, stock, supplier quotes and purchases are saved in local storage for the current browser and origin. There is no shared database or automatic synchronization. File URLs can have different storage behavior across browsers. Use **Files** to export a JSON backup before changing devices, clearing storage or moving from a local copy to a hosted URL. Restoring replaces the workspace after confirmation. The shopping CSV is a report, separate from the full backup.

Current device coordinates stay in memory. A nearby search shares its search area with Google Maps when opened. Manually entered store coordinates and addresses are part of the menu and backup. Keep exported files private.

## Vercel

Import the repository into Vercel and use the repository root. The [deployment configuration](vercel.json) serves the static files under `public` with the Other preset. No build step or environment variables are needed. Check the preview with a new menu before production use.

## Tests

The costing tests use Node's built-in test runner. The optional DOM workflow test uses jsdom as a development dependency. Use Node 24 or newer.

```sh
node --test tests/*.test.cjs
npm install --no-save --no-package-lock jsdom@29.1.1
node tests/workflow.cjs
```

The DOM test exercises the interface and persistence without making live location or network requests. It does not check browser layout.

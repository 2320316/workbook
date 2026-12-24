// Share the browser's exact unit conversion, costing and validation code with Deno.
const fs = require('node:fs'),
  path = require('node:path');
const read = (file) => fs.readFileSync(path.join(__dirname, '../public/' + file), 'utf8');
const target = path.join(__dirname, '../supabase/functions/kitchen/shared.mjs');
const ledger = read('core.js').split('if (typeof module')[0];
const validate = read('backup.js').split('function exportBackup()')[0];
fs.writeFileSync(target, ledger + '\n' + validate + '\nexport { Ledger, validateWorkspace };\n');

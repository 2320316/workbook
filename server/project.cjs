// Public project coordinates only. No server credential belongs in this project.
module.exports = {
  url: process.env.WORKBOOK_SUPABASE_URL || 'https://zkniojeguhdxpscswfzk.supabase.co',
  publishable:
    process.env.WORKBOOK_SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_BnvokJJh2fYtJj6N-6KOHg_aZZYqbg7',
};

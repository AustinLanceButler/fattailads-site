// db/migrations/0008_riffle_linkedin_feed.mjs — add RiffleCM's LinkedIn account
// (518934118) to the warehouse and to the RiffleCM Pacing sheet feed from 0007, so
// the sheet's LinkedIn lines (data_source prefix linkedin_api) fill.

export const id = '0008_riffle_linkedin_feed';

export const statements = [
  `insert into ads.ad_accounts (platform, account_id, client_id, label, parent_id, currency, timezone, feed_source_tag, backfill_from, enabled, config) values
     ('linkedin', '518934118', 'rifflecm', 'RiffleCM LinkedIn', null, 'USD', 'America/Chicago', 'linkedin_api', '2026-09-01', true, '{}'::jsonb)
   on conflict (platform, account_id) do nothing`,
  `update ads.sheet_feeds
     set accounts = '[{"platform":"google","account_id":"9507239294"},{"platform":"microsoft","account_id":"189252737"},{"platform":"meta","account_id":"act_1535696004154436"},{"platform":"linkedin","account_id":"518934118"}]'::jsonb
   where spreadsheet_id = '1Wnc-rY80eITlo_omM1CLmhmjvVp0ND81UJyxj8iMJMk' and tab = 'Data (SB)'`,
];

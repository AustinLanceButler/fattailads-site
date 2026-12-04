// db/migrations/0007_aot_riffle_feeds.mjs — register the AOT and RiffleCM pacing sheets.
// Same rows /api/admin/ingest {action:"seed"} would write, applied as a migration so no
// operator call is needed. Accounts and clients use DO NOTHING so an account already
// registered under another client keeps its row; the daily crons then ingest the
// trailing 35 days and push-sheets fills each sheet's "Data (SB)" tab.
//   AOT Pacing      12uWelThanT5QtPDxQNmEuNnFd1qX7jNY9yv3s63aA5M  (Google 2141777315)
//   RiffleCM Pacing 1Wnc-rY80eITlo_omM1CLmhmjvVp0ND81UJyxj8iMJMk  (Google 9507239294, Bing 189252737, Meta act_1535696004154436)

export const id = '0007_aot_riffle_feeds';

const COLS = `'{data_source,date,campaign,cost,clicks,impressions,conversions,campaign_status,daily_budget}'::text[]`;

export const statements = [
  `insert into ads.clients (client_id, display_name, timezone) values
     ('aot', 'Always On Time Transportation', 'America/New_York'),
     ('rifflecm', 'RiffleCM', 'America/Chicago')
   on conflict (client_id) do nothing`,
  `insert into ads.ad_accounts (platform, account_id, client_id, label, parent_id, currency, timezone, feed_source_tag, backfill_from, enabled, config) values
     ('google', '2141777315', 'aot', 'AOT Google Ads', null, 'USD', 'America/New_York', 'adwords', '2026-09-01', true, '{}'::jsonb),
     ('google', '9507239294', 'rifflecm', 'RiffleCM Google Ads', null, 'USD', 'America/Chicago', 'adwords', '2026-09-01', true, '{}'::jsonb),
     ('microsoft', '189252737', 'rifflecm', 'RiffleCM Bing', '254803593', 'USD', 'America/Chicago', 'bing', '2026-09-01', true, '{"report_time_zone":"CentralTimeUSCanada"}'::jsonb),
     ('meta', 'act_1535696004154436', 'rifflecm', 'RiffleCM Main (Meta)', null, 'USD', 'America/Chicago', 'facebook', '2026-09-01', true, '{}'::jsonb)
   on conflict (platform, account_id) do nothing`,
  `insert into ads.sheet_feeds (client_id, spreadsheet_id, tab, accounts, columns, header, window_rule, archive_sources, date_columns, min_rows, enabled, source) values
     ('aot', '12uWelThanT5QtPDxQNmEuNnFd1qX7jNY9yv3s63aA5M', 'Data (SB)',
      '[{"platform":"google","account_id":"2141777315"}]'::jsonb, ${COLS}, ${COLS},
      'month_start_minus_2', '{}', '{2}', 30, true, 'campaign_daily'),
     ('rifflecm', '1Wnc-rY80eITlo_omM1CLmhmjvVp0ND81UJyxj8iMJMk', 'Data (SB)',
      '[{"platform":"google","account_id":"9507239294"},{"platform":"microsoft","account_id":"189252737"},{"platform":"meta","account_id":"act_1535696004154436"}]'::jsonb, ${COLS}, ${COLS},
      'month_start_minus_2', '{}', '{2}', 50, true, 'campaign_daily')
   on conflict (spreadsheet_id, tab) do nothing`,
];

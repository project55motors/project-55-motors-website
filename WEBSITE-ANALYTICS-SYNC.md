# Website analytics → Airtable (daily, read-only reporting)

## Why
Project 55 Motors already stores aggregated page counts and anonymous click events in Cloudflare Workers KV. The admin dashboard's `/api/analytics` and `/api/events` routes deliberately require the existing staff session. This change adds a scheduled export to a dedicated Airtable table rather than exposing the analytics endpoint or extending the staff session. The original HTTP handlers and authentication checks remain unchanged.

## Deployment (approval required)
Use the existing admin Cloudflare Worker and preserve all of its existing routes, bindings and secrets. This repository has no Wrangler deployment config for that Worker, so do not deploy by assuming that a GitHub merge updates Cloudflare.

1. Open the private Website Analytics Daily table in the configured Airtable base. It must have one row per completed UTC date, with the date as the upsert key. Do not make the base/table public.

Required fields: Date_UTC (single-line text, primary), Page_Views and Lead_Actions (numbers), Vehicle_Views_JSON, Other_Pages_JSON, Action_Counts_JSON, Vehicle_Action_Pages_JSON, Countries_JSON and Traffic_Sources_JSON (long text), View_Data_Present and Event_Data_Present (checkboxes), Synced_UTC (single-line text).
2. Review the diff of the complete `admin-worker.js` file. Run the tests in this branch: `npm test` (Chromium is required for the optional browser tests). The new sync tests and all non-browser tests can also be run with `node --test tests/vat-stock-book/analytics-sync.test.mjs tests/vat-stock-book/dashboard.test.mjs tests/vat-stock-book/documents.test.mjs tests/vat-stock-book/worker.test.mjs`. Deploy the **complete** revised Worker only after the owner approves, preserving the current production `TRAFFIC_KV`, `AIRTABLE_BASE_ID`, `AIRTABLE_PAT`, accounting data and all other bindings.
3. Add one Worker variable (not a secret): `ANALYTICS_DAILY_TABLE_ID` = the dedicated analytics table ID provided privately (not the Cars table ID). The existing Airtable PAT needs its current record-write scope for this base and permission to write the new table. Do not create a broad new token or paste a PAT anywhere outside the Cloudflare secret settings. Do not use this table ID for the Cars binding.
4. In Workers & Pages → existing admin Worker → Settings → Triggers / Cron Triggers, add `15 2 * * *` (02:15 UTC daily). Preserve existing triggers. Cloudflare may take up to 15 minutes to propagate a new trigger. If deploying during the day, the first normal sync runs overnight.
5. After the first run, confirm the Worker log says "Website analytics sync completed" with 60 complete UTC dates, and confirm exactly one Airtable row per date with current `Synced_UTC`. Compare dashboard total and vehicle counts for overlapping completed days: dashboard windows include the current partial day; this table intentionally does not. Test that unauthenticated `GET /api/analytics?days=7` and `GET /api/events?days=7` remain HTTP 401. Confirm stock management and VAT Stock Book still operate normally.

## Data model and guarantees
- Rolls over the most recent 60 **completed** UTC days on each run. Two bounded Workers KV bulk reads (60 keys each) fetch only `a:day:YYYY-MM-DD` and `e:day:YYYY-MM-DD`. No session/settings keys are read; KV is not modified.
- Performs up to six sequential Airtable PATCH upserts, at most 10 rows per request, with the documented `Date_UTC` merge field. A repeated run is idempotent. No deletion. Older synced rows remain in Airtable.
- Identifies stock detail pages by the stable, case-insensitive Airtable record ID suffix, e.g. `recbltccrfmlfjup9`. Match this key to the lowercase Cars record ID, not the registration or changing title.
- Merges URL variants, discards query strings, unknown URLs, raw referrers and user-supplied tracking parameters. Only count maps with approved categories, coarse sources, and country codes are exported. Unknown event names are grouped as `other_action`. No names, IPs, VINs, email addresses, user agents or secrets are exported.
- A missing KV day is flagged with `View_Data_Present` or `Event_Data_Present` = false, rather than claiming a verified zero. Counts follow the dashboard's zero-for-missing convention, but monitoring must not interpret absent data as proof of no interest. A malformed aggregate fails the run before writes. On error, inspect the Worker logs (errors do not log raw data); next day's repeated upsert can recover any partial batch safely.
- `Lead_Actions` includes non-contact clicks (e.g. video/footers). The event-type and event-page counts are independent aggregate maps: do not infer which particular vehicle received an enquiry click. These are counts, not unique visitors, confirmed leads or sales.
- The Cron job uses the same admin Worker; if a separate scheduled-only Worker is preferred later, keep exactly the same data contract and leave the admin routes unchanged.

## Rollback
Remove the newly added Cron Trigger and `ANALYTICS_DAILY_TABLE_ID` variable or restore the prior admin Worker file. This stops further sync. Do not delete the new Airtable historical records. The ordinary dashboard will continue to read KV.

## Further work
If the owner wants attribution by vehicle and event type, make a separate proposed change to the tracking aggregate (joint vehicle-and-event counts with no identifiers). Keep it distinct from the current deployment; do not retrospectively attribute aggregated events.

References: [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Workers KV multiple-key reads](https://developers.cloudflare.com/kv/api/read-key-value-pairs/), [Airtable API request limits](https://support.airtable.com/articles/7735693959-Managing-API-call-limits-in-Airtable).

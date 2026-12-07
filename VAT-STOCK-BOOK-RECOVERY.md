# VAT stock-book recovery and sale completion

Sales on or after 1 November 2026 require the applicable purchase and sale checks even when a vehicle was acquired before registration or before the stock-book software upgrade. Cars record creation time and software activation time do not supply an accounting date or grant an exemption.

This change is prepared for review. The admin Worker was manually deployed, so the repository source must be compared with the exact deployed version before replacement. The exact deployed code, remaining dependencies and any production-only AI changes still require verification. No live financial backfill is included.

The owner supplied the production definitions of `vat_stock` and `vat_audit` on 7 December 2026. Their columns, constraints and timestamp defaults are compatible with the prepared ledger/audit operations. The tests now use those two definitions, including `vat_stock.created_at` and `vat_audit.at`, without a `vat_config` table. New-car creation checks the actual required schema and no longer depends on a software activation date. This confirms these table definitions only; deployed source, existing JSON payloads and other dependencies remain to be checked.

## Complete files to preserve in iCloud

There are **four release files**: three replacements and one new additive database migration.

| File | Purpose |
| --- | --- |
| `admin-worker.js` | Complete authenticated admin Worker, including existing AI research, generation and approval code; server-side completion enforcement and audited recovery. |
| `admin-dashboard.js` | Complete dashboard script, including existing-stock enrollment, recovery and historical-sale review UI. |
| `admin-dashboard.html` | Complete dashboard markup and the matching script cache version. |
| `migrations/0001_vat_historical_sales.sql` | New additive D1 schema for private historical reviews and concurrency guards; no vehicle records or financial facts are inserted. |

Save all four complete files and the test/documentation bundle to the intended iCloud folder, then read the files back and verify their hashes before requesting approval for live changes. A local download or a GitHub branch does not confirm an iCloud save. Do not use the test fixture schema as a production migration.

Only the **authenticated admin Worker** needs this VAT update. The public `cars-api.js` and `seo-render.js` Workers do not need to be replaced for this fix. Updating GitHub does not update a manually deployed Worker. Existing session, traffic, stock-refresh, Airtable and AI bindings/secrets must be retained; never replace secret values with placeholders.

## Workflow

Every Sold path enters the same accounting check: button, dropdown, row Save, status helper and direct API. A valid original purchase is required before an applicable sale can complete. Existing stock can be enrolled without creating a second Cars advert. Pending/unlinked acquisition claims and duplicate identities require reconciliation rather than another stock number.

Original purchase dates and consideration remain the original documented facts, including purchases before 1 November. New and recovered forms leave unknown accounting dates, prices, supplier classification and eligibility blank. Advertised Price, PDI dates, Cars creation time and sold-advert visibility timestamps are not used to infer accounting facts.

Sale completion validates purchase and sale information again, including supplier/buyer addresses, actual consideration, retained invoice references and evidence, resolved VAT treatment and explicit checks. Standard-rate Margin Scheme and normal-VAT calculations remain separate. Completed snapshots and audit events are durable before the public Sold sync. If that sync fails, retry the existing completed entry; do not issue another acquisition or sale.

Already-Sold recovery preserves its actual public status. Purchase enrollment/draft recovery does not rewrite Cars. Existing sold-advert visibility timestamps are retained; recovery time must not restart the advert retention window.

Historical disposals before registration have a separate private reviewed outcome requiring an actual pre-registration sale date, evidence and confirmation. A review records identity, actor/time and an audit trail without a synthetic stock number, accounting amounts, VAT computation or public status write. Valid reviewed historical sales do not appear on the VAT Stock Book screen, in actionable recovery or in accounting exports. Saving a review closes the dialog; its record remains accessible through Stock → Accounts for corrections or revocation. There is no registration allowlist. A historical outcome never authorizes a later direct Sold transition; reopening revokes it, and issued accounting entries require a documented correction instead.

The recovery scan reads every Cars page and flags Sold vehicles with missing/incomplete applicable records. Reviewed historical outcomes are separate from the actionable queue and report filters. A partial or failed scan is reported as unavailable, not a successful empty audit. Direct changes made outside the authenticated admin workflow need reconciliation too; an external system's history cannot be inferred from current status alone.

Automatic invalidation applies to status changes through this admin Worker. Direct Airtable edits do not provide a status-transition history in the inspected schema, so a Sold → Available → Sold cycle outside this workflow cannot be inferred from the final status. For a buyback/re-acquisition, create a new acquisition record rather than reusing the old reviewed disposal; mistaken reviews require explicit revocation.

## Interrupted status operation

The generation guard prevents a stale status write from reopening an issued sale. Normal failures release the guard in `finally`. If an invocation stops before that cleanup, the guard deliberately remains closed; it must not expire automatically while the original Airtable request could still be in flight.

Diagnose such an interruption read-only with `SELECT car_id, generation FROM vat_historical_guards WHERE reopening=1`, then compare the actual Cars identity/status, ledger completion and review/audit rows. Establish that the original invocation has ended and no status operation remains active. Preserve the exact rows, prepare a scoped maintenance correction and obtain approval. A reviewed maintenance action should use D1 `db.batch` to clear only the expected car/generation with `reopening=1` and conditionally append a `guard_recovered` audit event in the same transaction. Require exactly one affected guard row; otherwise assume no recovery success. Do not change Cars, reinstate a historical review or reopen an issued sale as part of the unlock. If the operation's state cannot be established, keep it blocked and investigate. The deployment migration never clears guards or changes vehicle records.

## Before an approved production release

1. Export and compare the exact deployed admin Worker, modules and binding names. Reconcile any production-only AI or other code before treating this complete file as a replacement.
2. Identify the authoritative private ledger. The repository uses D1 `VAT_DB`; an Airtable table with the same user-facing name is a separate store. Verify existing tables, columns, constraints and records read-only. This migration assumes the existing `vat_stock`/`vat_audit` design; it does not create or replace that ledger.
3. Run the tests against the reconciled source and verify the complete iCloud copies. Obtain explicit approval for the exact merge/deployment and any later record corrections. A draft PR is not approval.
4. After approval, back up the actual Worker and database, apply the additive historical-review migration once to the verified database, update the admin Worker with retained bindings/secrets, then publish the matching dashboard script and HTML together. Publishing the backend first fails closed if the old frontend is briefly still cached. Do not run the test fixture SQL against production.
5. Verify auth, existing/new stock sale checks, historical review/revocation, failed-sync retry, private-data isolation and existing AI research/generate/approve in the intended environment. Stop and reconcile any schema/source mismatch rather than switching storage or altering records automatically.
6. Recover actual missing sales one at a time using original documents. Record historical exclusions separately with evidence. Reconcile unsold stock and review subsequent Sold/ledger mismatches, duplicate claims and sync-pending entries. Never backfill unknown facts or amend issued invoices/returns automatically.

## Tests

Use Node 24 or later and run `npm test`. Worker tests use in-memory SQLite implementing D1 atomic batches, synthetic Airtable records, KV sessions and mocked OpenAI; unknown network destinations fail. Dashboard unit tests execute actual functions. Optional real Chromium tests use intercepted local-only requests; they run when Playwright and Chromium are available and skip explicitly otherwise. Set `CHROMIUM_PATH` if the browser is not `/usr/bin/chromium`.

The final local run passed **78 tests with no failures or skips**: 51 Worker, 22 dashboard unit and 5 real Chromium cases. Both JavaScript syntax checks and `git diff --check` passed. Tests cover original stock-on-hand purchases, required facts and VAT dates/calculations, recovery, historical review/revocation, report boundaries, duplicate requests, atomic audit rollback, status-sync retry and deterministic reopen/completion races. The display follow-up verifies reviewed pre-registration sales stay off the VAT screen and CSV, while successful review closes the dialog and correction remains available through Accounts.

The AI checksum fixture records the unmodified repository baseline at commit `79e13864fe7c024af6bd897f779aaddd42d108a4`; it verifies source preservation alongside mocked AI operations. It does not establish parity with an unseen deployed Worker. Browser dashboard scripts are checked as classic scripts, while the Worker is an ES module.

## References

- https://www.gov.uk/guidance/buying-and-selling-second-hand-motor-vehicles-using-the-vat-margin-scheme
- https://www.gov.uk/vat-margin-schemes/keeping-records
- https://www.gov.uk/guidance/how-to-work-out-the-margin-and-vat-due-using-vat-margin-schemes

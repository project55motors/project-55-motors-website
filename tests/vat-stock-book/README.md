Run `npm test` from the repository root with Node 24 or later. Worker and dashboard unit tests require no dependency installation. Optional browser cases additionally use the `playwright` package and Chromium at `/usr/bin/chromium` (or `CHROMIUM_PATH`); unavailable capabilities produce explicit skips.

All records, names, amounts and invoices are synthetic. Worker network calls are intercepted; unexpected destinations fail. Real-browser requests are fulfilled locally or aborted. No production credentials or live records are used.

`schema.fixture.sql` is an inferred test fixture, not a verified production schema or migration. The harness then applies the actual additive historical-review migration to this test database. Production compatibility still requires the deployed source, binding and schema comparison described in `VAT-STOCK-BOOK-RECOVERY.md`.

The AI SHA-256 fixture captures the unchanged AI regions/functions from baseline commit `79e13864fe7c024af6bd897f779aaddd42d108a4`. It avoids duplicating the complete baseline source in this test folder. These checks and mocked AI operations verify repository preservation, not parity with an unseen manually deployed Worker.

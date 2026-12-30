# Finsight AI

An expense auditing application for uploading receipts, extracting data, flagging anomalies and producing reports. The frontend uses React, TypeScript and Vite; the API uses Express and PostgreSQL.

## Requirements

Install Node.js 20.19+ or 22.12+, npm and PostgreSQL. Receipt analysis requires a Groq API key; PDF receipt rendering needs verified Poppler tools on the backend. Mistral OCR is optional.

## Local setup

From the repository root, install dependencies with `npm ci --prefix backend` and `npm ci --prefix frontend/finsight_ai`.

Create a PostgreSQL database, then apply the schema: `psql "postgresql://USER:PASSWORD@localhost:5432/DATABASE" -f database/schema.sql`.

Create `backend/.env` with `DATABASE_URL`, a strong `JWT_SECRET` and `GROQ_API_KEY`. For opt-in OCR only, set `RECEIPT_OCR=mistral` and `MISTRAL_API_KEY` and optionally `PORT` (default 5000). Keep secrets out of Git.

Run `npm run dev --prefix backend` and, in a second terminal, `npm run dev --prefix frontend/finsight_ai`. Open the URL printed by Vite.

With no `VITE_API_URL`, the client uses same-origin `/api` requests. Vite proxies those requests to the local API on port 5000 during development. For production, route `/api` to the backend or explicitly configure a trusted API origin at build time.

For an existing database, follow the [tax snapshot migration and rollback guide](#tax-snapshot-migration-and-rollback) before enabling the updated save path. Legacy totals remain visible, but a PDF requires a new saved calculation.

## Checks

Run `node --test backend/salaryTax.test.js backend/historyReports.test.js backend/receiptFiles.test.js backend/receiptInput.test.js backend/authorization.test.js` from the repository root. These tests use fictional inputs, temporary upload folders and mocked database, identity and extraction providers. They do not need service credentials, PostgreSQL or network access. The separate SQL smoke test below requires a disposable PostgreSQL database.

Run `npm run build --prefix frontend/finsight_ai` to type-check and build the frontend. A working database and API keys are needed to exercise the full receipt workflow.

The optional browser check uses an existing trusted Playwright runtime and a verified Chromium executable. After building the frontend with the default same-origin API, run `node frontend/finsight_ai/tests/auth-submit.cjs "ABSOLUTE_BROWSER_PATH"` where Playwright is already available to Node. The check intercepts all page requests, validates Enter and click submissions on login and registration, and never creates an account.

## Receipt processing and privacy

Only receipts explicitly marked INR or ₹ are accepted. The extractor must preserve the original total and unit prices. The API rejects foreign, mixed and unclear currencies with HTTP 422 and never applies an exchange rate. Totals exclude historical rows marked with another or unknown currency. Older receipts that were previously converted and labeled INR cannot be identified reliably. Review them against the originals before relying on totals.

Submitting a document shares data with third parties, even when the file is stored locally. Currency checks happen after extraction. A rejected document may already have reached these providers.

- **Groq** receives uploaded PNG/JPG images, locally rendered PDF page images, or extracted PDF text if optional OCR succeeds. Configure `GROQ_API_KEY` for receipt extraction.
- **Mistral OCR** is off by default, even if a key is present. Only opt in with both `RECEIPT_OCR=mistral` and `MISTRAL_API_KEY` if you want to send original documents to this additional provider. If OCR fails or times out, the app uses direct image analysis or local PDF rendering.
- **Cloudinary** stores the original receipt when all three storage settings below are configured. An uploaded cloud copy can remain even if extraction fails. Rejected local uploads are removed on a best-effort basis. Deleting a saved receipt removes its database record and does not erase copies from storage.

### PDF receipts on a fresh clone

The npm dependencies include PDFKit for writing PDFs. Rendering uploaded PDFs for vision also requires **Poppler** on the backend host. No binary is downloaded by this project. PNG and JPG support needs only Groq and works without Poppler.

1. Provide a trusted Poppler installation with both `pdfinfo` and `pdftoppm` (on Windows, the .exe files). Verify the source and signatures or published checksums before use. Keep the installation directory and its libraries protected from uploads and other untrusted writes.
2. Set `POPPLER_BIN` to the **absolute directory** containing both executables. For a separately verified build set `POPPLER_PDFINFO_SHA256` and `POPPLER_PDFTOPPM_SHA256` to the expected SHA-256 digests from that trusted build. Never accept a hash from an unverified download as proof of trust.
3. From the repository root, run `node --test backend/receiptInput.test.js` with those settings in the process environment. Confirm the real rendering test passes rather than skips. Restart the backend after configuration changes.

On the Windows test host, Poppler 26.11.0 came from the OpenAI Codex Primary Runtime package. Both executables had valid OpenAI OpCo, LLC Authenticode signatures. The backend recognizes that specific build on the Windows PATH using pinned SHA-256 digests. The versioned directory on that host was

```text
C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\native\poppler\Library\bin
```

This path is machine-specific. A missing executable or mismatched digest disables local PDF rendering. Without usable OCR the app asks for a clear PNG or JPG. It does not submit a PDF as an image.

The upload limit is 10 MB. Local rendering accepts one receipt spanning up to three pages, rejecting longer documents instead of dropping pages. Each page is rendered in memory to JPEG with a 1600-pixel longest side. Pages go together in order to [Groq vision](https://console.groq.com/docs/vision). The analysis deadline is 8 seconds, including up to 1.5 seconds for optional OCR, 3 seconds for rendering and 6 seconds for Groq, with provider retries disabled. The browser stops waiting for the whole request after 9.5 seconds. Upload transfer, optional cloud storage and database time are outside the server analysis deadline.

### Fictional receipt examples

These vendors and amounts are invented test data. No transaction took place. The examples do not establish tax eligibility.

| File | Select category | Expected result |
| --- | --- | --- |
| [Rent PNG](examples/receipts/fictional-rent.png) | Rent Receipt | INR 12,500 on 2025-08-04 |
| [Clinic JPG](examples/receipts/fictional-clinic.jpg) | Medical Bills | INR 850 on 2026-01-12 |
| [USD rent PNG](examples/receipts/fictional-usd.png) | Rent Receipt | Reject USD 99 with `UNSUPPORTED_CURRENCY` |

[Mock extraction data](examples/receipts/fictional.json) describes the two INR inputs. The JSON is used by tests and cannot be submitted as a document. To check the UI manually in a disposable environment, choose **Files → Upload Document**, select the matching category and image, then choose **Upload**. A real upload can contact providers and create a database record. The multipart fields are `receipt` and `category`. Generated files under `output/` are ignored and are unnecessary for the tests.

## Accounts and access

Public registration creates user accounts only. Requests for elevated roles are rejected. The API reloads the current role from the database after verifying the session. Users see their own receipts and estimates. Admins can list records across accounts with attribution. Local file downloads, report generation, link creation and deletion remain owner-scoped. The public report endpoint separately requires a valid signed link.

## Storage and configuration

The local receipt directory is created on demand and must be writable by the backend. Local files are retrieved through the authenticated owner's `/api/receipts/:id/file` endpoint. Static `/uploads` URLs are no longer served. Local storage still uses external services for receipt extraction when you submit a document.

Tax PDFs are generated in memory on request from the saved snapshot. Preview and download use the authenticated API. Sharing a copy requires an explicit action in the device share sheet. The optional signed-link API still works for supported snapshots. Anyone with a valid link can access that report until the link expires. The old report upload endpoint has been removed. Previously hosted copies are unaffected.

Without Cloudinary credentials, uploads are stored in `backend/uploads`. To use Cloudinary, set `CLOUDINARY_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in `backend/.env`. Do not commit credentials or receipt uploads.

If `psql` is unavailable, after setting `DATABASE_URL` initialize an empty database with `node backend/db/seed.js`.

## Tax snapshot migration and rollback

For an existing PostgreSQL database, confirm the target database and schema, back up the table, and schedule a short window for the table lock. Run only [001_tax_snapshot.sql](database/migrations/001_tax_snapshot.sql) before deploying the new API. The application does not run migrations on startup. Fresh installations already include this nullable column in [schema.sql](database/schema.sql).

With an explicit, preconfigured PostgreSQL connection, from the repository root run

```sh
psql -X -v ON_ERROR_STOP=1 -d <database> -f database/migrations/001_tax_snapshot.sql
```

Running the migration again leaves both history and snapshots intact. Verify that the column is nullable JSONB with no default. If a different definition already exists, stop and resolve the mismatch before deploying. Existing rows stay NULL. The app labels those rows as legacy and asks for recalculation before making a PDF.

```sql
SELECT data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = current_schema() AND table_name = 'transactions'
  AND column_name = 'tax_snapshot';
```

For a smoke test on a disposable PostgreSQL database, run `psql -X -v ON_ERROR_STOP=1 -d <test_database> -f database/tests/tax_snapshot.sql`. It uses a temporary table, applies the real migration twice and rolls back.

### Rollback

Stop snapshot writes and roll back the API and client together. Prefer leaving the nullable column in place so saved reports remain recoverable. If the column must be removed, first confirm it was created by this migration and preserve a verified backup of the row IDs and snapshots in secure storage. Dropping it permanently loses the saved breakdown and prevents regenerating those PDFs. Other transaction columns remain intact.

```sql
BEGIN;
ALTER TABLE transactions DROP COLUMN IF EXISTS tax_snapshot;
COMMIT;
```

Reapplying the migration only recreates an empty column. Restore snapshots from the backup by transaction ID before resuming the new API.

## Project layout

`backend/` contains the Express API; `frontend/finsight_ai/` contains the Vite client; `database/schema.sql` defines the PostgreSQL schema.

Built during the FantomCode Hackathon 2026.

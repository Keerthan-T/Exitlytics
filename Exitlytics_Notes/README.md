# Exitlytics • Groww contract notes (local test release)

For the Exitlytics_Gmail edition with MongoDB, Portfolios and Import installed.
Stop the dashboard and backend with Ctrl+C. Extract once so Exitlytics_Notes sits
beside backend and dashboard. From the project root, in PowerShell, run

    node .\Exitlytics_Notes\install.cjs --apply

Without --apply it previews the files. Backups are under the printed
%USERPROFILE%\Exitlytics-backups\notes-... path. To revert code, restore the
backup's backend and dashboard folders and remove only files in ADDED-FILES.txt.
This does not revert MongoDB writes. Use Undo latest merge for the latest update
to an existing portfolio. No dependency installation or schema change is required.
Restart with npm start in backend, then npm start in dashboard in a second terminal.

## First test

Use a current Chrome or Edge browser at http://localhost:3001. Sign in and open
Import trades. Select the correct portfolio. Choose local contract note PDFs or
Find a file in Gmail. The Gmail sender is editable. Connect, choose one note,
then Review selected PDF. A Gmail connection is optional for local files.
Use the full original PDF with all pages. Images and screenshots cannot be imported.

Enter the password locally only. Click Read PDFs. Check every line, quantity, price,
time and exchange against the annexure. Check the suggested ticker or enter the
same ticker as in your Groww Excel file. Verify the portfolio and continue to
Preview import. Cancel without saving if the results are unexpected. For the
November example expect one BSE buy at 11:00:55 IST on 13 November for 2 shares
at 895.30, gross 1790.60. If already present, verify zero new trades before
opening the report. Check your original portfolio and allotted shares before
using this for IPO sales. This reader never creates a missing IPO buy.

## Data and limits

- Local PDF.js 5.6.205 from Mozilla, Apache 2.0 license included. Password and
  files are used in the browser. Parsed trades including order and trade IDs
  go to your existing backend for preview, then to MongoDB on confirmation.
  Use a trusted local device. Do not share credentials or a full note.
- On-demand search checks up to 15 messages over 90 days. Gmail permission is
  mailbox-wide read access. Check the sender yourself. The picker lists Excel
  and CN or Contract_Note PDFs. Other names can be selected through local files.
- Up to five PDFs for one account and one password, each up to 8 MB and 20 pages.
  Different recognized account numbers in filenames are blocked. The user must
  verify the account. Filenames and passwords alone do not prove account identity.
- Supports text-based equity notes matching the supplied November layout only.
  Requires trade date, signed gross amounts, ISIN subtotals, annexure and matching
  equity quantities, WAP and gross obligation. Rounding differences, alternate
  layouts, scans, wrapped names, derivatives and mixed documents can cause rejection.
  No fallback from an average to invented executions. Use Excel for rejected notes.
- Matching existing ticker and ISIN matters. The current portfolio can suggest
  tickers by ISIN. Repeated trades use exchange, date and trade ID. Across Excel
  and PDF, same-side daily totals for the same instrument must match in quantity
  and gross value to skip duplicates. Mismatches block the batch. Existing Excel
  aggregates are retained when totals match. They are not replaced with split fills.
  New PDF executions are stored individually. Use only complete daily data.
- Tests used a synthetic password-protected PDF, example rows and simulated
  Gmail, browser PDF text and database responses. The original PDFs, production
  workbook parser, user Gmail and Atlas were not accessed.

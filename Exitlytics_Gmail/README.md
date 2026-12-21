# Exitlytics • Gmail attachment picker (personal local testing)

This update is optional. It requires the Exitlytics_Portfolios and Exitlytics_Import
updates already installed. Keep the backend running. Stop the dashboard with Ctrl+C.
Extract the ZIP once so Exitlytics_Gmail sits beside dashboard. In PowerShell
from the project root run

    node .\Exitlytics_Gmail\install.cjs --apply

Omit --apply for a preview. The installer backs up the original import dialog under
%USERPROFILE%\Exitlytics-backups. For rollback, restore that file and remove the
three new files listed in ADDED-FILES.txt. No database migrations or npm packages.

## Free Google setup

1. Use https://console.cloud.google.com/ to create a personal project. Leave billing
   unlinked and use Standard tier. Do not enable a paid trial or the Scaled tier.
2. Under APIs & Services > Library, find Gmail API and enable it.
3. In Google Auth Platform, configure Branding with an app name and support
   email. Under Audience choose External, stay in Testing and add your Gmail
   address as a test user. Only connect accounts whose owners have authorized access.
4. Under Data Access add https://www.googleapis.com/auth/gmail.readonly .
5. Under Clients create a Web application OAuth client. In Authorized JavaScript
   origins add http://localhost and http://localhost:3001 . Use the public client ID.
   Do not put a client secret, access token, PAN or Gmail password in React.
6. In dashboard/.env.local keep existing settings and add this line, replacing
   the example with your own client ID. Keep the dashboard on port 3001.

       REACT_APP_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com

7. In PowerShell from the project root run

       cd .\dashboard
       npm start

## Use

Open http://localhost:3001, sign in to Exitlytics, select Import trades and
choose the correct portfolio. Click Find a file in Gmail. Enter the exact sender
address from a trusted Groww email and click Connect Google & search. Check
which Google account is selected. The grant is mailbox-wide read access.
A dedicated mailbox can reduce exposure. If you do not want this grant,
close the panel and continue using manual uploads.

The app searches up to 15 matching messages in 90 days and requests file
metadata. Check the source yourself. Matching a From address does not verify
authenticity. Only a selected separate .xlsx attachment up to 8 MB is downloaded
to the browser. It gets a generated filename. A compatible, unencrypted Groww
order history workbook is required. Preview sends parsed orders to the existing
Exitlytics backend. Review the portfolio and duplicate counts before confirming.
Avoid submitting other financial documents. Files behind links are not retrieved.

Password-protected contract note PDFs are listed only. There is no PDF extraction,
PAN collection, background sync, automatic portfolio matching or mailbox modification.
If your inbox only has PDFs, use manual Excel import for now. The Gmail token is
held in memory during the picker session. Closing the picker discards the app's
copy. To revoke Google access go to https://myaccount.google.com/connections .
The browser loads Google's Identity Services script on opening the configured
picker. Use on a trusted local machine. Do not deploy publicly without reviewing
Google's restricted-scope verification and data handling requirements.

If the popup fails, check the test user, origin, popup settings, client ID and
that you restarted the dashboard. The local tests used simulated Google authorization,
Gmail responses, sample parsed orders and database substitutes. No live Gmail
or Atlas connection was tested.

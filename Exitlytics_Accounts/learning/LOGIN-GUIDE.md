# Learn login by following one report

Start with the two fictional CSV files in the sample folder. This walkthrough uses only an Exitlytics account on your PC.

## 1. Follow the click

Open frontend/src/LandingPage/navbar.js. The two links select a form on the dashboard through the auth query parameter. The dashboard handles authentication so both links use the same account service.

In dashboard/src/Components/accountAccess.js, read SignIn.submit. A form collects the email and password, plus a name for registration. The function sends JSON using accountRequest from dashboard/src/utils/accountApi.js. The browser handles the cookie with credentials set to include. The password is never stored in React local storage.

## 2. See what the server does

Open backend/accounts/accountApi.js and find authenticate. The server checks input, normalizes the email and limits repeated attempts. At signup it creates a random salt, derives a password key using Node's scrypt function, then stores the salt and key. At login it repeats the calculation with the saved salt and compares the result.

The database has four tables.

| Table | Purpose |
| --- | --- |
| users | Person, email, password verification data and last active report |
| sessions | Hash of a random session token, owner, tab check and expiry time |
| reports | Owner, report name, saved input data and a fingerprint for duplicate detection |
| annotations | A journal note or classification change associated with one report and row |

## 3. Understand a session

A successful login creates a random token. The server sends it in an HttpOnly cookie. The cookie is scoped to the account API. React receives a display name, email, saved report list and active report. It also gets a separate value called scope to detect an old tab sending requests after the signed-in account changes.

Open browser DevTools and choose Network. Filter by /api/account/. Refresh the dashboard. Look at the request names and status codes. Avoid sharing screenshots of headers, payloads or cookies because they can contain credentials and trades.

| Action | Expected request | What to observe |
| --- | --- | --- |
| Open dashboard | GET session | The current user or a signed-out state |
| Create account | POST signup | The new session starts and sample trades appear |
| Import a file | POST report | The report appears in your initials menu |
| Save a journal entry | POST note | A successful response after clicking Save note |
| Mark an IPO manually | POST classify | The selection stays after reload |
| Switch reports | POST open | React rebuilds the dashboard from the saved inputs |
| Sign out | POST logout | The server removes the session and expires the cookie |

A session lasts up to 12 hours. Signing out invalidates it earlier. The saved reports remain on disk. Reloading after logout should show the login screen.

## 4. Understand ownership

Authentication answers “Who signed in?” Authorization answers “Can that person open this report?”

Find reportFor in the backend. Its SQL query checks both the report ID and the user ID from the session. Try the following exercise.

1. Create account A, import the sample pair and add a note to the first sale.
2. Sign out. Create account B and check the empty Saved reports menu.
3. Import the same files in account B. The note from A should be absent.
4. Sign in again as A. Check that your original note is still there.

The app keeps anonymous notes from older releases separate because they have no verified owner. Each saved report has its own notes and classification overrides.

## 5. Run the tests yourself

From a PowerShell terminal inside the extracted update folder, run

    node --test backend/tests/accounts.test.js tests/journal.test.mjs

The account tests start a temporary server and database. Your real account database stays untouched. Open backend/tests/accounts.test.js and follow the second-account and restart tests. As a practice change, add a test for a missing full name during registration. Expect an HTTP 400 response.

## Further reading

- [Node.js SQLite API for v22.19.0](https://nodejs.org/download/release/v22.19.0/docs/api/sqlite.html)
- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

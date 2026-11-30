# Meeting Attendance

English meeting registration with no participant or organizer account required.

1. Open the website and select **Create Meeting**.
2. Save the private management link using **Copy Private Management Link**.
3. Share only the check-in link or QR code with attendees.
4. Use the management link to correct entries, add participants, close check-in, and export Word or Excel.

Each newly created meeting has its own management key. The key stays in the management link's fragment and is sent to the API in a request header. Only a hash is stored on the server. A check-in link cannot read the participant list, edit a meeting, or export records. Links created or opened on this browser are remembered on this browser. Save the private link to use another computer or recover access after clearing browser data.

## Hosting

- **GitHub Pages website:** https://wynnalways.github.io/meeting-attendance/
- **Repository:** https://github.com/Wynnalways/meeting-attendance
- **Static interface:** docs/; publish from branch main, folder /docs.
- **Shared API, D1 database, QR generation, Word and Excel export:** existing Sites backend at https://wynn-meeting-attendance.cometantelope1.chatgpt.site . GitHub Pages does not run the backend or store attendance submissions.
- **Backend source:** server/. It is an archive of the application code, without its original hosting identity, credentials, or runtime data. Deploying it on another service requires a Worker-compatible server and a D1 binding named DB, the SQL migrations, and an updated API origin/CORS allowlist.

No real attendance database or management keys are included in this repository. Existing historical meetings retain their original owner authorization and are not made public by the new creation flow.

## Rebuild the static interface

With Node.js installed, set ATTENDANCE_API_ORIGIN to the backend HTTPS origin, then run:

    node tools/build-pages.mjs server docs

The API currently permits the GitHub Pages origin above. If the repository name or account changes, update the frontend origin, the allowed QR frontend URL, and backend CORS policy together.

## Export template

The approved Word template is embedded in server/app/record-template.ts. Its original package/styles are filled by server/app/template-export.ts. The migration preserves these files unchanged. Training meetings include Trainer after Meeting Chair. Word omits check-in times; Excel includes them.

## Access verification

    node tools/verify-link-access.mjs server

This uses an isolated in-memory database and checks anonymous creation, hashed keys, cross-meeting isolation, protected exports, duplicate check-ins, closure, manual additions and CORS. It does not create test records in the production database.

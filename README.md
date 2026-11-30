# Meeting Attendance

Soft lavender meeting management, public QR check-in, organizer accounts, and administrator approval.

Website: https://wynnalways.github.io/meeting-attendance/

## For organizers

1. Open the website and select **Request Access**.
2. Register an independent account and contact Wynn for approval. No GitHub, ChatGPT or Microsoft 365 account is required.
3. After approval, sign in and select **Create Meeting**.
4. Share the check-in link or QR code with attendees.
5. Sign in to edit the meeting, add/correct attendees, close check-in or export Word/Excel.

Organizers can access only their own meetings. Attendees do not sign in. The administrator can approve, decline and disable organizer accounts and oversee all meetings. Existing check-in tokens are preserved.

You can bookmark the website or create a desktop shortcut through your browser.

## Administrator

The administrator login name is **wynn**. Initial password setup is performed through a private one-time setup link, provided separately. No password or setup token is in this repository. Once an administrator exists, setup cannot be reclaimed through that link. Passwords have a per-account salt, PBKDF2-SHA256 and a secret server-side pepper. Sessions expire after 12 hours; disabling an account or changing its password revokes sessions.

Old private management links are no longer an alternative to sign-in. An approved account that holds a valid legacy link can associate that meeting with its account. The site administrator retains access to historical meetings.

## Hosting and network access

- GitHub Pages hosts the static interface from **main /docs**.
- The existing backend at https://wynn-meeting-attendance.cometantelope1.chatgpt.site supplies the D1 database, account approval, QR generation and document exports.
- GitHub Pages cannot run the backend. The server code is archived under **server/** without the original hosting identity or runtime data.
- The app has no Wi-Fi SSID allowlist. If a company Wi-Fi or mobile network cannot reach GitHub Pages or the backend domain, application code cannot override that network restriction. The operator needs to resolve domain reachability with the network administrator or arrange an accessible hosting endpoint.
- Anonymous check-in remains public. Organizer registration never automatically grants permission to create or export meetings.

## Build and deploy

Set ATTENDANCE_API_ORIGIN to the backend HTTPS origin, then run:

    node tools/build-pages.mjs server docs

The backend requires a Worker-compatible host, a D1 binding named DB and the SQL migrations in server/drizzle. Configure AUTH_PASSWORD_PEPPER as a secret and preserve its value across deployments; replacing it makes existing password hashes unusable. Configure ORGANIZER_SETUP_TOKEN as a separate secret for initial setup. Neither value belongs in source code or frontend assets. The original Sites authentication remains available only for its existing trusted site-owner boundary.

The approved Word template and its filling code remain in server/app/record-template.ts and server/app/template-export.ts. They are unchanged by this UI update. Training records support Trainer; Word excludes check-in time and Excel includes it.

## Validation

    node tools/verify-organizer-approval.mjs server

The account test uses an isolated in-memory SQLite database. It verifies administrator setup, pending applications, approval, organizer isolation, administrator access, public check-in, revoked sessions and protected exports. UI testing used temporary local data, never production test attendees.

The welcome illustration was created for this project using the built-in ImageGen tool and is included in docs/assets and server/public/assets. Production secrets, real attendance records, caches and node_modules are excluded from the source archive.

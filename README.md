# TicketDesk

Internal ticket system. Next.js 15, React 19, SQL Server.

Boards (Board and Table views), tickets with status, priority, assignee and due date, subtasks (monday.com style), comments, attachments, roles and login, email notifications, three automations, and time tracking (time in each status, a start/stop timer, and manual time).

## Run it on your computer

1. Create an empty SQL Server database, for example `CREATE DATABASE TicketDesk;` (SQL Server 2016 or newer, or Azure SQL).
2. `cp .env.example .env` and fill it in. Make `SESSION_SECRET` a random string of 32+ characters. Set `SEED_ADMIN_EMAIL` and a real `SEED_ADMIN_PASSWORD`.
3. `npm install`
4. `npm run db:setup` creates the tables and the first admin. Safe to run again. Add `-- --demo` to also create a demo agent and requester.
5. `npm run dev`, then open http://localhost:3000 and sign in with the admin.

## Deploy on Hostinger

- Use a plan that supports Node.js apps (Business web hosting or Cloud). Hostinger's .NET support is VPS only, and none of its plans include SQL Server.
- **SQL Server must live somewhere else** that Hostinger can reach (your company server, or Azure SQL). Open its firewall for the Hostinger IP. Hostinger's own database is MySQL, which this app does not use.
- Upload with GitHub or a zip. Build command `npm run build`, start command `npm start`. Node 20 or newer.
- Put every value from `.env.example` into the Hostinger environment settings. Set `APP_URL` to your public address.
- Run `npm run db:setup` once from your own computer, pointed at the same database.
- `UPLOAD_DIR` must be a folder that survives redeploys, outside the app folder.
- Add a scheduled job (cron) every 10 to 15 minutes that calls `https://your-site/api/cron/run` with the header `x-cron-secret: <CRON_SECRET>`. It sends queued emails and the "due date passed" alerts.
- Set the SMTP values or no emails will go out.

## Roles

- admin: everything, plus users and automations.
- agent: works on tickets, tracks time, sees reports.
- requester: raises tickets and follows their own.

## Automations (Automations page, admin)

1. Status becomes Done: email the requester.
2. New ticket with a category: assign the category owner (set owners on the same page).
3. Due date passed: email the assignee once.

## Time tracking

"Time open" is the time spent in Open, In progress and Waiting. Done time is not counted. Timers: one running timer per person; starting another stops the first. Closing a ticket stops its timers.

## Checks

`npm run typecheck`, `npm test`, `npm run build`.

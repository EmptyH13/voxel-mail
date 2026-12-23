# Voxel Mail

Public 3D inbox viewer and private admin panel for the mail of your own domain.
It only receives mail: nothing in this project can send it.

## How it works

1. Cloudflare Email Routing receives everything sent to the domain and runs the Worker.
2. The Worker asks `/api/inbound/check` whether the address exists and is active. If not, the email is dropped.
3. If it does, the Worker saves the full email in R2 (`raw/`) and notifies `/api/inbound`.
4. The site parses it, stores the message in Neon and the allowed attachments in R2 (`att/`), and deletes the original.
5. If the site is down, the email waits in R2 and the Worker retries every 15 minutes.

Calls are signed with HMAC-SHA256 over timestamp, path and body, with a 5-minute window.
The Worker does not parse the email because the free plan allows 10 ms of CPU per run.

Allowed attachments: pdf, png, jpg, gif, webp, txt, csv, ics, docx, xlsx, pptx, odt, ods.
At most 10 MB and 25 files per email. Anything else is skipped, but the message is kept.
Cloudflare rejects emails over 25 MB before they reach the Worker.

## Try it on your PC, without any account

You need Node.js 22 or later. Open two PowerShell windows in this folder. If PowerShell blocks `npm`, use `npm.cmd`.

```powershell
npm install
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run the last command twice: one result is `INBOUND_HMAC_SECRET` and the other `ENCRYPTION_KEY`. In `.env`, also set
`ADMIN_PATH`, put any text in the two R2 keys, and set both database URLs to
`postgresql://postgres:postgres@127.0.0.1:5433/mail`. Then, in the first window:

```powershell
npm run local:db
```

And in the second one:

```powershell
npm run db:migrate
npm run seed:admin
npm run dev
```

The site is at <http://localhost:3000> and the panel at `http://localhost:3000/YOUR_ADMIN_PATH`.
Real mail and attachments need the steps below.

## Go live

Follow the steps in order. Put every key in `.env` or in the service that needs it, never in the code.

### 1. Move the DNS to Cloudflare

> If the domain already receives mail somewhere else, that service will stop receiving it.

1. Create an account at <https://dash.cloudflare.com>, add your domain and pick the **Free** plan.
2. Cloudflare gives you two nameservers.
3. In Namecheap: **Domain List → Manage → Nameservers → Custom DNS**. Paste both and save.
4. Wait until Cloudflare shows the domain as **Active**. It can take 24 to 48 hours.

### 2. Create the Neon database

1. Create a project at <https://neon.tech>.
2. Under **Connect**, copy the string with *Connection pooling* on, and also the direct one.

`neon.ts` and `.neon` link this folder to the Neon project for the `neon` command line tool. The site does not use them.

### 3. Create the R2 bucket

1. In Cloudflare, enable **R2**. It may ask for a payment method even if you stay within the free tier.
2. Create a bucket named `voxel`. **Do not enable public access.**
3. Create an R2 API token with **Object Read & Write** permission, limited to that bucket.
4. Save the Access Key ID, the Secret Access Key and the S3 endpoint.

### 4. Create the Turnstile widget

In Cloudflare, open **Turnstile**, add a widget for your domain and copy the site key and the secret key.

### 5. Configure, create the tables and the admin

Fill in `.env` following its comments, with the Neon strings instead of the local ones. Then:

```powershell
npm run db:migrate
npm run seed:admin
```

1. Type a username and a password of at least 12 characters.
2. Sign in at the address it prints. Then turn on **Settings → Two-step sign-in** to ask new devices for a phone code.

To change the password, use **Change password** at the top of the panel. If you forget it, run the command again (it also turns off two-step sign-in) with the same username.
After 5 failed attempts the account locks for 15 minutes, then 1 hour, then 6 hours. The lock only affects new devices:
a device that has signed in before is remembered for 180 days and has its own limit of 10 attempts every 15 minutes.
After 2 failures from one network, new devices must also pass a Turnstile check. Changing the password forgets every
device. Each admin only sees their own addresses, messages, accounts and activity. A session lasts 8 hours, or 30 minutes without activity.

**Save a copy of `ENCRYPTION_KEY` outside this PC.** Without it, the saved secrets cannot be recovered.

### 6. Deploy the site to Netlify

Netlify has to build the project itself: password hashing uses a native library that differs between Windows and Linux.

1. Create a **private** GitHub repository and push this folder. `.gitignore` already leaves out `.env` and `.local`.
2. In <https://app.netlify.com>, choose **Add new project → Import an existing project** and pick the repository.
   `netlify.toml` already holds the build settings.
3. Add every variable from `.env` as an environment variable, except `DIRECT_DATABASE_URL`,
   `DATABASE_URL_UNPOOLED` and the ones starting with `NEON_`, which only your PC needs.
   Mark the keys, secrets and `DATABASE_URL` as secret values.
4. Connect your GitHub account under **User settings → Connected accounts**. The Free plan blocks deploys of private
   repositories when the author of the commit is not a member of the Netlify team.
   If it still blocks your own commits, make the repository public (it holds no secrets) or contact Netlify support.
5. Deploy, then open **Domain management** and add your domain. If the site asks visitors to log in to Netlify, allow
   public access to production in the project's visitor access settings.
6. In Cloudflare, under **DNS → Records**, add these two with the proxy **off** (grey cloud, *DNS only*):

| Type | Name | Target |
| --- | --- | --- |
| CNAME | `@` | `apex-loadbalancer.netlify.com` |
| CNAME | `www` | `YOUR-PROJECT.netlify.app` |

The proxy has to stay off so that Netlify sees the visitor's real IP, which the limits and the audit log use.
Netlify creates the HTTPS certificate once the records are visible.

### 7. Deploy the Worker

Check `MAIL_DOMAIN` and `WEB_URL` in `worker/wrangler.toml`. Then:

```powershell
cd worker
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put INBOUND_HMAC_SECRET
```

Paste the same secret you set in `.env`.

### 8. Enable Email Routing

1. Open **Email Routing** for your domain in Cloudflare and enable it. Accept the DNS records it suggests.
2. The three **MX** records tell other servers to deliver the mail of your domain to Cloudflare. Remove any older MX.
3. Under routing rules, edit **Catch-all**: action **Send to a Worker**, Worker `voxel-mail-inbound`, and turn it on.

### 9. Test it

1. In the panel, open **Mail** and create the address `hello`.
2. Send an email from Gmail to `hello@yourdomain.com`.
3. Open the site, type `hello` and wait up to 10 seconds.

If it does not show up, run `npx wrangler tail` inside `worker` and send another email:

| Message | Likely cause |.
| --- | --- |
| `responded 401` | `INBOUND_HMAC_SECRET` is not the same in the Worker and in Netlify |
| `responded 500` | A variable is missing in Netlify, or Neon or R2 is failing. Check the function logs in Netlify |
| `responded 503` or a network error | The site is paused or `WEB_URL` is wrong |
| Nothing at all | The catch-all is off or does not point to the Worker |

### 10. Stop others from sending as your domain

Your domain never sends mail, so tell other servers to reject anything that claims to come from it. Do this after the test.

| Type | Name | Content |
| --- | --- | --- |
| TXT | `@` | `v=spf1 include:_spf.mx.cloudflare.net -all` |
| TXT | `_dmarc` | `v=DMARC1; p=reject; adkim=s; aspf=s` |

- Email Routing adds its own SPF record, ending in `~all`. **Edit that record** instead of adding another: a domain with
  two SPF records is invalid.
- Keep the `include`. With only `v=spf1 -all`, Cloudflare marks Email Routing as misconfigured.
- Leave the MX records and the DKIM record as they are.

## Public site

- Typing the alias is enough; the domain is filled in. The inbox refreshes every 10 seconds, every 30 after
  5 minutes, and stops after 10 minutes without activity until someone moves the mouse, types or touches the screen.
- A missing, private or disabled address looks exactly like an empty inbox.
- After opening 6 different addresses without messages in 15 minutes, Turnstile is required.
- The 3D view lowers its quality on slow devices. A flat 2D view replaces it without WebGL, with reduced motion or on
  weak phones.

- Pages for visitors appear in Spanish or English, following the browser. The panel is always in English.
- `https://yourdomain.com/#name` opens an inbox directly. The name stays in the browser and out of the server logs.
- A verification code found in an email is shown on top with a copy button.
- New mail plays a sound, which can be turned off, and shows a count in the tab title. A hidden tab checks every
  30 seconds, for 10 minutes.

## Backups

Every day between 06:00 and 08:00 UTC the Worker asks the site for a copy of the database. It is encrypted with a key
derived from `ENCRYPTION_KEY`, stored in R2 under `backup/`, and kept for 14 days. Above 100 MB of mail it becomes
weekly, on Sundays, to stay within Neon's free transfer.

```powershell
npm run backup -- list
npm run backup -- check 2026-12-24
npm run backup -- restore 2026-12-24
```

- `restore` adds what is missing. It never changes or deletes what exists, but it does bring back things you deleted.
- Attachments already live in R2 and are not copied: the files of a deleted message are gone for good.
- Deleted messages remain inside the encrypted copies until those expire.

## Security

- Each network (IPv4 address or IPv6 /64) waits 10 seconds between inboxes. Refreshing an open one has no wait.
- Sign-in attempts and failed inbox searches are counted per IP in the database, in tables that clean themselves up.
- Password, key recovery and security mail are encrypted with AES-256-GCM. **Mail and notes are not encrypted**,
  because search uses them: do not write passwords in the notes.
- The first admin is the owner and manages the others in **Settings**. Deleting an admin deletes everything they had.
- Every time a secret is shown or copied, it is logged with date and IP.
- Email HTML is sanitized and shown isolated, without scripts and with remote images blocked.
- Images embedded in an email appear as attachments, not inside the text.
- Every page has a Content Security Policy with a new nonce per request. Inline styles stay allowed because emails need
  them, and image sources stay open because the reader can choose to load remote images.
- HSTS makes browsers use only HTTPS on the domain for a year. It does not include subdomains.
- `package.json` overrides `effect` and `mysql2`, which the Prisma CLI uses, with versions that fix known vulnerabilities.
  Remove the overrides once Prisma includes them.

## Free tier limits

Checked in December 2026. Limits change, so check each pricing page.

| Service | Limit | If exceeded |
| --- | --- | --- |
| Netlify | 300 credits per month | **The site is paused** until the next cycle. Emails wait in R2 |
| Neon | 1 GB, 100 compute hours (CU) and 5 GB of transfer per month | Storage: writes fail. Compute or transfer: the database stops until the next period |
| Cloudflare Workers | 100,000 runs per day, 10 ms of CPU | The run fails and that email may be lost |
| Cloudflare R2 | 10 GB, 1 million writes and 10 million reads per month | **The excess is billed.** `R2_STORAGE_LIMIT_MB` stops attachments first |

Netlify charges 15 credits per production deploy, 20 per GB of traffic, 10 per GB-hour of compute and 2 per 10,000
requests. Twenty deploys use the whole month, so group your changes and use Deploy Previews, which are free.
An inbox in use makes up to 360 requests per hour, and also keeps the Neon database awake.

## Commands

| Command | Use |
| --- | --- |
| `npm run dev` | Site in development mode |
| `npm run local:db` | Local database, stored in `.local` |
| `npm run seed:admin` | Create an admin or reset its access |
| `npm run backup` | List, check and restore backups |
| `npm run mailbox` | Create and list addresses, read messages |
| `npm test` | Tests with a temporary PostgreSQL, no external services |
| `npm run typecheck` | Type checking |
| `npm run build` | Production build |

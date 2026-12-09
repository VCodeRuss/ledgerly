# Ledgerly

**A modern, self-hosted web interface for Firefly III.**

Ledgerly gives Firefly III a redesigned dashboard, responsive navigation and a consistent light and dark interface. Manage your finances through the Firefly III REST API while keeping your existing accounts, transactions and database. Ledgerly has no financial database of its own; Firefly III remains responsible for accounting and balances.

> Ledgerly is an unofficial, independent project and is not affiliated with or endorsed by Firefly III. **An existing Firefly III installation is required.** Tested backend: **Firefly III 6.7.8** (REST API v1). Back up your Firefly III installation before trying any new frontend; start with a disposable instance if possible.

[![Listed in Firefly III Docs](https://img.shields.io/badge/Firefly%20III%20Docs-Listed-blue)](https://docs.firefly-iii.org/)

[![License: AGPL v3](https://img.shields.io/badge/license-AGPLv3-blue)](LICENSE) [Releases](https://github.com/VCodeRuss/ledgerly/releases) · [Docker package](https://github.com/VCodeRuss/ledgerly/pkgs/container/ledgerly) · [Report an issue](https://github.com/VCodeRuss/ledgerly/issues)

## v1.4.1 — Cash accounts and multiple origins (release candidate)

- Explicit cash payer/payee for income and expenses, including cloning and mixed expense splits. Firefly III resolves the internal cash account; it is distinct from an asset cash wallet. Internal cash counterparties are displayed as `(cash)` in transaction entries, recent transactions and subscription history.
- Multiple configured browser origins, with per-origin CSRF validation and Secure cookies for HTTPS.
- Contributions from Kevin (PR #1 and PR #2), with maintainer safety corrections. See [release notes](RELEASE-NOTES.md) for scope and verification limits.

## v1.4.0 — Architectural Vault

A presentation-focused update: unified dashboard, Continuous Ledger transaction layout, compact account screens, custom static branding and redesigned Firefly III connection screen. Existing accounting and security behavior is retained. The unused Next.js image optimizer is disabled and its native runtime packages are excluded from the Docker images. See [release notes](RELEASE-NOTES.md) for scope, retained evidence and limitations.

## Screenshots — Architectural Vault

[![Ledgerly v1.4.0 Architectural Vault dashboard in dark mode](docs/screenshots/v1.4.0/dashboard-desktop-dark.png)](docs/screenshots/v1.4.0/dashboard-desktop-dark.png)

*Ledgerly v1.4.0, using fictional demo data. Select a screenshot to view it at full size.*

| Light dashboard | Continuous Ledger |
| --- | --- |
| [![Light dashboard](docs/screenshots/v1.4.0/dashboard-desktop-light.png)](docs/screenshots/v1.4.0/dashboard-desktop-light.png) | [![Continuous Ledger transactions in dark mode](docs/screenshots/v1.4.0/transactions-desktop-dark.png)](docs/screenshots/v1.4.0/transactions-desktop-dark.png) |
| **Account detail** | **Vault Entry** |
| [![Account detail in dark mode](docs/screenshots/v1.4.0/account-detail-desktop-dark.png)](docs/screenshots/v1.4.0/account-detail-desktop-dark.png) | [![Vault Entry in dark mode](docs/screenshots/v1.4.0/vault-entry-desktop-dark.png)](docs/screenshots/v1.4.0/vault-entry-desktop-dark.png) |

### Mobile experience

<p align="center">
  <a href="docs/screenshots/v1.4.0/dashboard-mobile-dark.png"><img src="docs/screenshots/v1.4.0/dashboard-mobile-dark.png" width="30%" alt="Mobile dashboard in dark mode"></a>
  <a href="docs/screenshots/v1.4.0/transactions-mobile-dark.png"><img src="docs/screenshots/v1.4.0/transactions-mobile-dark.png" width="30%" alt="Mobile transaction filters in dark mode"></a>
  <a href="docs/screenshots/v1.4.0/account-detail-mobile-dark.png"><img src="docs/screenshots/v1.4.0/account-detail-mobile-dark.png" width="30%" alt="Mobile account detail in dark mode"></a>
</p>

<details>
<summary>Complete v1.4.0 screenshot gallery (18 views)</summary>

**Desktop**

| Screen | Light mode | Dark mode |
| --- | --- | --- |
| Dashboard | [![Dashboard, desktop, light mode](docs/screenshots/v1.4.0/dashboard-desktop-light.png)](docs/screenshots/v1.4.0/dashboard-desktop-light.png) | [![Dashboard, desktop, dark mode](docs/screenshots/v1.4.0/dashboard-desktop-dark.png)](docs/screenshots/v1.4.0/dashboard-desktop-dark.png) |
| Transactions | [![Transactions, desktop, light mode](docs/screenshots/v1.4.0/transactions-desktop-light.png)](docs/screenshots/v1.4.0/transactions-desktop-light.png) | [![Transactions, desktop, dark mode](docs/screenshots/v1.4.0/transactions-desktop-dark.png)](docs/screenshots/v1.4.0/transactions-desktop-dark.png) |
| Account detail | [![Account detail, desktop, light mode](docs/screenshots/v1.4.0/account-detail-desktop-light.png)](docs/screenshots/v1.4.0/account-detail-desktop-light.png) | [![Account detail, desktop, dark mode](docs/screenshots/v1.4.0/account-detail-desktop-dark.png)](docs/screenshots/v1.4.0/account-detail-desktop-dark.png) |
| Account register | [![Account register, desktop, light mode](docs/screenshots/v1.4.0/account-register-desktop-light.png)](docs/screenshots/v1.4.0/account-register-desktop-light.png) | [![Account register, desktop, dark mode](docs/screenshots/v1.4.0/account-register-desktop-dark.png)](docs/screenshots/v1.4.0/account-register-desktop-dark.png) |
| Vault entry | [![Vault entry, desktop, light mode](docs/screenshots/v1.4.0/vault-entry-desktop-light.png)](docs/screenshots/v1.4.0/vault-entry-desktop-light.png) | [![Vault entry, desktop, dark mode](docs/screenshots/v1.4.0/vault-entry-desktop-dark.png)](docs/screenshots/v1.4.0/vault-entry-desktop-dark.png) |

**Mobile**

| Screen | Light mode | Dark mode |
| --- | --- | --- |
| Dashboard | [![Dashboard, mobile, light mode](docs/screenshots/v1.4.0/dashboard-mobile-light.png)](docs/screenshots/v1.4.0/dashboard-mobile-light.png) | [![Dashboard, mobile, dark mode](docs/screenshots/v1.4.0/dashboard-mobile-dark.png)](docs/screenshots/v1.4.0/dashboard-mobile-dark.png) |
| Transactions | [![Transactions, mobile, light mode](docs/screenshots/v1.4.0/transactions-mobile-light.png)](docs/screenshots/v1.4.0/transactions-mobile-light.png) | [![Transactions, mobile, dark mode](docs/screenshots/v1.4.0/transactions-mobile-dark.png)](docs/screenshots/v1.4.0/transactions-mobile-dark.png) |
| Account detail | [![Account detail, mobile, light mode](docs/screenshots/v1.4.0/account-detail-mobile-light.png)](docs/screenshots/v1.4.0/account-detail-mobile-light.png) | [![Account detail, mobile, dark mode](docs/screenshots/v1.4.0/account-detail-mobile-dark.png)](docs/screenshots/v1.4.0/account-detail-mobile-dark.png) |
| Vault entry | [![Vault entry, mobile, light mode](docs/screenshots/v1.4.0/vault-entry-mobile-light.png)](docs/screenshots/v1.4.0/vault-entry-mobile-light.png) | [![Vault entry, mobile, dark mode](docs/screenshots/v1.4.0/vault-entry-mobile-dark.png)](docs/screenshots/v1.4.0/vault-entry-mobile-dark.png) |

</details>

## Product Demo

The screenshot gallery above is the visual walkthrough for this release.

<details>
<summary>Historical product demonstration (v1.2.0)</summary>

Explore Ledgerly v1.2.0 through an automated product walkthrough recorded with Playwright using synthetic financial data.

[![Watch the Ledgerly product demo](https://img.youtube.com/vi/5M2FGNvLE44/maxresdefault.jpg)](https://youtu.be/5M2FGNvLE44)

**[▶ Watch the full product demonstration](https://youtu.be/5M2FGNvLE44)**

No installation required to view the demo.

</details>

<details>
<summary>Historical screenshots (earlier interface)</summary>

| Light mode | Dark mode |
| --- | --- |
| [![Ledgerly dashboard in light mode](docs/screenshots/dashboard-desktop-light.png)](docs/screenshots/dashboard-desktop-light.png) | [![Ledgerly dashboard in dark mode](docs/screenshots/dashboard-desktop-dark.png)](docs/screenshots/dashboard-desktop-dark.png) |

<details>
<summary>Mobile screenshots</summary>

| Light mode | Dark mode |
| --- | --- |
| ![Ledgerly mobile dashboard in light mode](docs/screenshots/dashboard-mobile-light.png) | ![Ledgerly mobile dashboard in dark mode](docs/screenshots/dashboard-mobile-dark.png) |

</details>

All screenshots use fictional demo data and show the earlier interface, not the v1.4.0 redesign.

</details>

## Quick start with Docker

You need Docker with Compose v2, a reachable Firefly III server and a Firefly III Personal Access Token (PAT). No source checkout, Node.js installation or local image build is needed. The image is intended for Linux AMD64 and ARM64.

Use the v1.4.1 image below only after its publication; until then retain your existing v1.4.0 deployment.

### 1. Create `compose.yaml`

In a new, empty directory, save this file:

```yaml
services:
  ledgerly:
    image: ghcr.io/vcoderuss/ledgerly:1.4.1
    init: true
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    ports:
      - "127.0.0.1:${LEDGERLY_PORT:-3001}:3000"
    environment:
      NODE_ENV: production
      DEMO: "0"
      LEDGERLY_SESSION_SECRET: ${LEDGERLY_SESSION_SECRET:?Set a private session secret in .env}
      LEDGERLY_ORIGIN: ${LEDGERLY_ORIGIN:-http://127.0.0.1:3001}
      FIREFLY_URL: ${FIREFLY_URL:?Set your Firefly III URL in .env}
      FIREFLY_PUBLIC_URL: ${FIREFLY_PUBLIC_URL:?Set the browser-facing Firefly III URL in .env}
      DATA_IMPORTER_URL: ${DATA_IMPORTER_URL:-}
```

### 2. Create `.env`

Save this in the same directory. Replace `REPLACE_WITH_GENERATED_SECRET` with a new, private 64-character hexadecimal string and adjust the Firefly addresses to your setup.

```dotenv
LEDGERLY_SESSION_SECRET=REPLACE_WITH_GENERATED_SECRET
LEDGERLY_ORIGIN=http://127.0.0.1:3001
LEDGERLY_PORT=3001
FIREFLY_URL=http://host.docker.internal:8080
FIREFLY_PUBLIC_URL=http://localhost:8080
```

Generate the secret locally using **one** of these commands. Copy the generated value into `.env` privately; keep the same value across restarts.

Linux / macOS (OpenSSL):

```sh
openssl rand -hex 32
```

Windows PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
[BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
```

The example addresses work on Docker Desktop when Firefly III is reachable via the host's port 8080. For a remote backend, use its reachable HTTP(S) address; for Firefly III on the same Docker network or a Linux host, see the networking instructions below. `FIREFLY_URL` is the server-to-server address; `FIREFLY_PUBLIC_URL` is the browser-facing address. **Do not put your PAT in this file.** Keep `.env` out of source control and restrict access to it.

### 3. Start Ledgerly

```sh
docker compose up -d
docker compose ps
```

Open **[http://127.0.0.1:3001](http://127.0.0.1:3001)** once the container is healthy. Enter your Firefly III PAT in Ledgerly's Connect screen. Create one in your existing Firefly III profile if you don't already have one.

That's it. Ledgerly connects to your existing installation; it does not install Firefly III, migrate its database or seed data.

To stop Ledgerly, run `docker compose stop`. To start it again, run `docker compose up -d`.

## Features

- Responsive dashboard and navigation, light and dark themes.
- Asset accounts with account roles, credit-card payment metadata, bank identifiers, notes and virtual balances.
- Liability accounts (loans, debts and mortgages), with guided borrowing, repayment, lending and receiving repayment in the same currency.
- Expense and revenue accounts, account-name search, archiving/restoring and native ordering for active asset and liability accounts.
- Account transaction period filters and native historical closing balances for assets and liabilities, with opening-balance explanations.
- Income, expenses, split transactions and transfers, with reference fields and additional accounting dates.
- Foreign-currency income and expenses with separate original and account-currency amounts.
- Transaction relationships, eligible same-currency goal-linked transfers, advanced filters, browser-local saved filters and review-before-save cloning.
- Bulk category and tag changes, deletion and ordinary expense counterparty reassignment with full-group previews and per-group results.
- Statement reconciliation preview and history, with opt-in flag-only Apply and recorded Undo for eligible PHP/USD transactions. Persistent operation evidence supports recovery after interruption.
- Multi-currency transfers, custom currency management and per-currency net worth.
- Categories, tags, budgets, subscriptions and savings goals.
- Recurring transaction schedules, rules, reports and report CSV export.
- Optional link to the separately installed Firefly III Data Importer.
- Docker deployment with demo mode disabled by default and non-root runtime; an explicit reviewed API method/path allowlist ([route inventory](docs/PROXY-ALLOWLIST.md)).

## Optional reconciliation Apply and Undo

Statement preview and history are available without enabling writes. To enable the verified flag-only workflow, first back up Firefly III and try the setup against a disposable backend. Reconciliation writes are disabled by default. Keep the same session secret and persistent reconciliation storage across updates.

For the image-based Compose quick start above, add these entries to the existing `ledgerly` service (merge with its existing environment):

```yaml
    environment:
      LEDGERLY_BATCH_PRODUCTION: "${LEDGERLY_BATCH_PRODUCTION:-0}"
      LEDGERLY_BATCH_DIRECTORY: /app/reconciliation
      LEDGERLY_BATCH_CHECKPOINT_DIRECTORY: /app/reconciliation-checkpoint
      LEDGERLY_BATCH_STORE_ID: ${LEDGERLY_BATCH_STORE_ID:?Set a stable UUID v4}
      LEDGERLY_BATCH_STORE_SECRET: ${LEDGERLY_BATCH_STORE_SECRET:?Set a private store secret}
    volumes:
      - reconciliation:/app/reconciliation
      - reconciliation-checkpoint:/app/reconciliation-checkpoint
```

Add these top-level named volumes (outside `services`):

```yaml
volumes:
  reconciliation:
  reconciliation-checkpoint:
```

In the same private `.env`, set `LEDGERLY_BATCH_PRODUCTION=0`, a fresh lowercase UUID v4 for `LEDGERLY_BATCH_STORE_ID` and a distinct private 64-character lowercase hexadecimal `LEDGERLY_BATCH_STORE_SECRET` (use the secret-generation instructions above, not the session secret). Keep these values stable. With all Ledgerly workers using this store stopped, provision **only new, empty volumes**, once:

```sh
docker compose stop ledgerly
docker compose run --rm --no-deps ledgerly node /app/provision-reconciliation-store.mjs
```

Require `PASS: reconciliation store provisioned` before changing `LEDGERLY_BATCH_PRODUCTION=1` in `.env` and running `docker compose up -d --force-recreate ledgerly`. If provisioning fails, stop; never retry over a partial store or replace existing evidence. Source-based installations can use the supplied `docker-compose.reconciliation.yml` overlay with `docker-compose.prod.yml` and the same provisioning procedure.

Use fresh review and explicit confirmation; recorded Undo applies to verified Ledgerly operations, not arbitrary historical reconciliation. Batches are non-atomic, and independent Firefly writers are not locked by Ledgerly. Keep the evidence and checkpoint volumes and private configuration backed up; never delete volumes or reset an uncertain operation. Read the [backup and recovery policy](docs/M3.5-PRODUCTION-RECONCILIATION.md) before enabling writes. For unsupported transactions or nonzero statement differences, use native Firefly reconciliation.

## Advanced setup and documentation

<details>
<summary><strong>Networking, production deployment and HTTPS</strong></summary>

### Connecting to an existing Firefly III

- **Docker Desktop (Windows/macOS):** `host.docker.internal` refers to the host. `localhost` inside a container refers to the container itself. A Firefly port bound only to host loopback may not be reachable from Docker Desktop; prefer a shared network instead of exposing Firefly III more broadly.
- **Linux Docker Engine:** when the upstream runs on the host, add the following under the `ledgerly` service and use `http://host.docker.internal:8080` in `FIREFLY_URL`. The host service must listen on an interface reachable from Docker, not only loopback.

  ```yaml
      extra_hosts:
        - "host.docker.internal:host-gateway"
  ```

- **Existing Docker network:** attach Ledgerly to the same existing network as Firefly III. Identify its actual network name and Firefly service name using `docker network ls` and your Firefly III Compose file. Add the service-level `networks` entry and the top-level `networks` entry below to your existing `compose.yaml` (keep all other settings).

  ```yaml
  services:
    ledgerly:
      networks:
        - firefly_existing
  networks:
    firefly_existing:
      external: true
      name: ${LEDGERLY_FIREFLY_NETWORK:?Set your existing Docker network name}
  ```

  Update `.env` with your real network and service DNS names. For example, Ledgerly's disposable development stack uses:

  ```dotenv
  LEDGERLY_FIREFLY_NETWORK=ledgerly-dev_default
  FIREFLY_URL=http://firefly:8080
  FIREFLY_PUBLIC_URL=http://localhost:8080
  ```

  The external network already exists; Ledgerly will not create or remove it. Do not copy the example network name unless it matches your installation.

- **Remote Firefly III:** set `FIREFLY_URL` to its reachable HTTPS base URL and `FIREFLY_PUBLIC_URL` to its browser-facing URL. Do not append `/api/v1` or embed credentials, query strings or fragments. Use a trusted certificate.

### Access from another device or domain

The quick start deliberately publishes only the Ledgerly web port on host loopback. HTTP is allowed for loopback access only. For remote access, use a trusted HTTPS reverse proxy, set `LEDGERLY_ORIGIN` to the exact browser-facing HTTPS origin (including any nonstandard port) and preserve the original Host and Origin headers. Multiple access URLs can be configured as a comma-separated list, e.g. `http://127.0.0.1:3001,https://ledgerly.example.com`. The first entry is used by the container health check. Every request is matched against its own configured Host; cross-origin writes between listed origins remain blocked. Do not configure different schemes for the same normalized host and port. HTTPS keeps its Secure, HttpOnly, SameSite=Strict, host-only `__Host-ledgerly_session` cookie even with HTTP loopback entries present. HTTP loopback retains the original `ledgerly_session` cookie. Cookies are host-scoped, not port-scoped; use distinct hostnames when separate same-scheme browser sessions are needed. Sign in separately on distinct hosts. The trusted reverse proxy must terminate HTTPS, preserve Host and Origin, strip client-supplied forwarding headers and keep direct access to the upstream application private. The application does not use forwarded headers to authorize an origin. Keep Firefly's upstream connection secured as well when it crosses an untrusted network.

Example Nginx location inside an existing TLS virtual host, for a reverse proxy running on the host:

```nginx
location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
}
```

Use a valid certificate and redirect HTTP to HTTPS. A containerized reverse proxy needs a shared Docker network and the Ledgerly service address (not its own loopback). Restrict access to trusted users; do not publish Firefly III's database port. Preserve the app's CSP and cache-control headers, and don't log cookies or request bodies.

### Restart, update or remove

```sh
docker compose restart ledgerly
docker compose ps
```

After modifying `.env`, apply it with `docker compose up -d --force-recreate ledgerly`; a restart alone does not reload environment values. Keep the same session secret, origin and upstream to preserve unexpired browser sessions. To update, change the image tag in `compose.yaml` to the desired released version, then run `docker compose pull` and `docker compose up -d`. Prefer explicit version tags over `latest`.

`docker compose down` removes this Ledgerly-only project, not the external Firefly III network or its database. Never remove Firefly III's volumes as part of Ledgerly installation or updates.

</details>

<details>
<summary><strong>Security, backups, recurring transactions and imports</strong></summary>

Ledgerly handles the PAT on the server and stores it in an authenticated-encrypted, HttpOnly, SameSite=Strict session cookie (Secure on HTTPS). The session is browser-held, not a plaintext token accessible to JavaScript. Writes require the configured origin; API forwarding uses an explicit reviewed method/path allowlist, body and query validation, and a single trusted upstream. Unsupported routes (including account deletion) are denied; resource identifiers are numeric, with narrowly validated currency-code routes and a literal conversion-preference read. Production pages use a nonce-based CSP. The image runs as a non-root user, excludes the Ledgerly seed script and does not include npm/Yarn tooling. Production Compose forces demo mode off and does not inject a managed PAT.

Keep `.env` private, owner-readable where possible, and do not share configuration dumps or screenshots containing credentials. Shell variables can override `.env` values in Compose. Keep one session secret per installation; rotating it invalidates sessions. Sessions last up to seven days. Revoke compromised tokens in Firefly III. See [SECURITY.md](SECURITY.md) for vulnerability reporting.

**Recurring transactions:** Ledgerly manages recurrence definitions; Firefly III executes them through its native [scheduled task / cron](https://github.com/firefly-iii/docs/blob/main/docs/docs/how-to/firefly-iii/advanced/cron.md). Configure cron on your existing backend even if Ledgerly is stopped. For Docker installations, use the backend's documented cron mechanism (for example, `php /var/www/html/artisan firefly-iii:cron` in the Firefly container as its web user). Ledgerly does not run that command automatically.

**Backups:** follow [Firefly III's backup guide](https://github.com/firefly-iii/docs/blob/main/docs/docs/how-to/firefly-iii/advanced/backup.md). Back up the database consistently, along with uploads, private configuration and required secrets such as the backend `APP_KEY`. CSV export is not a complete backup. Ledgerly has no backup or restore feature.

**Data Importer:** install Firefly III's [Data Importer](https://docs.firefly-iii.org/) separately. Set `DATA_IMPORTER_URL` in `.env` to its browser-facing HTTP(S) base URL (without embedded credentials, query strings or fragments) and recreate Ledgerly. A link appears in Settings when configured. Ledgerly does not perform imports or forward credentials to it.

</details>

<details>
<summary><strong>Troubleshooting and verification</strong></summary>

| Symptom | What to check |
| --- | --- |
| Image pull denied or not found | Verify the version exists and the GHCR package is public. No login should be needed for a public package. |
| Port already in use | Change `LEDGERLY_PORT` and the port in `LEDGERLY_ORIGIN` together (e.g. 3002). |
| HTTP 403 opening Ledgerly | Use the exact configured origin. `localhost` and `127.0.0.1` are different hosts. |
| Cannot connect to Firefly III | Check `FIREFLY_URL` from inside the container, the backend's network and port, and use `host.docker.internal` or a shared network where appropriate. |
| Authentication fails | Check the PAT privately in Firefly III and ensure the configured browser-facing URL matches the Connect screen. |
| Session lost after recreate | Verify the session secret, origin and upstream have not changed. |
| Unhealthy container | Check `docker compose logs --tail 60 ledgerly`. The health check probes Ledgerly, not backend authentication. |

Useful commands (run in the directory containing `compose.yaml`):

```sh
docker compose ps
docker compose logs --tail 60 ledgerly
docker compose exec -T ledgerly node -e "fetch(process.env.FIREFLY_URL,{redirect:'manual'}).then(r=>console.log('Upstream HTTP status:',r.status)).catch(()=>{console.error('Upstream unreachable');process.exitCode=1})"
docker compose exec -T ledgerly node -e "console.log('UID:',process.getuid(),'DEMO:',process.env.DEMO,'Managed token:',Boolean(process.env.FIREFLY_TOKEN))"
```

A backend HTTP response demonstrates reachability, not successful authentication. Do not disable TLS verification to fix connection errors. Expected runtime values are a non-root UID, `DEMO: 0` and `Managed token: false`.

For a fresh installation test, use a disposable Firefly III backend and a separate empty directory. Pull and start the image, connect, check existing accounts/transactions, run `docker compose restart ledgerly`, then refresh and verify the same records and unexpired session. Confirm no extra backend/database service is deployed. Inspect the browser console for unexpected CSP violations or missing assets. Do not create or delete real financial records for testing.

</details>

<details>
<summary><strong>Build from source, local development and tests</strong></summary>

If you prefer building locally, clone this repository and check out the desired release tag. From its root, the existing `docker-compose.prod.yml` builds the standalone Next.js image instead of pulling GHCR. Docker Desktop / Compose v2 and Node.js 22.12+ (for the initializer) are required for these commands.

```sh
node scripts/init-prod-env.mjs
docker compose --env-file .env.prod -f docker-compose.prod.yml build ledgerly
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build ledgerly
```

Review the generated `.env.prod` before starting. The initializer never overwrites an existing file. For an existing shared Docker network, configure the upstream and `LEDGERLY_FIREFLY_NETWORK`, and add `-f docker-compose.prod.network.yml` to every Compose command (including stop/restart). For Ledgerly's disposable development stack, `node scripts/init-prod-env.mjs --dev-network` initializes the matching values. Do not stop or recreate existing backend services; avoid port conflicts with other Ledgerly instances.

Native development uses Node.js 22.12+, locked dependencies and private development configuration. Keep your existing launcher, development Compose file, `.env.dev`, `.env.local` and volumes unchanged. The seed script is only for explicitly confirmed disposable development use.

```sh
npm ci
node scripts/init-session-env.mjs
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Set `LEDGERLY_ORIGIN` and `FIREFLY_URL` for your native development environment. See [.env.example](.env.example). `npm start` runs a native production build. The Dockerfile uses Next.js standalone output and bundled static assets.

Fixture browser tests use isolated synthetic data and do not require your Firefly III PAT. The separate real-backend account suite requires a disposable Firefly III 6.7.8 instance and a synthetic user token, never a personal token. See [e2e/README.md](e2e/README.md):

```sh
npm ci --prefix e2e --no-audit --no-fund
npm run --prefix e2e install:browser
npm run --prefix e2e test:fixture
npm run --prefix e2e test
```

For live account regression, see [the disposable integration harness](integration/README.md) and run `npm run --prefix e2e test:accounts` after setting up its isolated backend. Do not use a personal or development Firefly instance.

**v1.3.0 verification:** live disposable Firefly III 6.7.8 tests cover the previous transaction contracts plus 12 representative PHP/USD reconciliation cases, minimum mutation payloads, authenticated browser Apply and recorded Undo after restart, and controlled lost-response recovery with competing Ledgerly workers. See the historical v1.3.0 entry in the [changelog](CHANGELOG.md), [release checklist](RELEASE-CHECKLIST.md) and [parity ledger](docs/PARITY-LEDGER.md) for the tested scope and outstanding checks. These checks do not establish full Firefly parity or cross-browser compatibility.

</details>

**v1.4.0 preparation:** Firefly III 6.7.8 remains the tested backend baseline from v1.3.0; the supported REST contract and existing reconciliation restrictions are unchanged. Full Firefly III parity is not claimed. The separate development parity ledger retains 1,305 open obligations at RC.0b.4k; this UI-only release closes none of them. The isolated release candidate passed offline regression checks. Firefly III 6.7.8 remains the only tested backend baseline; the Tier 0 comparison against 6.7.15 was blocked by unavailable authoritative candidate schema. No re-pin or newer-version support claim. Final image and publication acceptance remain pending. Retained UI evidence, mobile performance exceptions, security and packaging limitations are documented in [release notes](RELEASE-NOTES.md). See [third-party notices](THIRD-PARTY-NOTICES.md) for runtime licensing and source access information.

## Known limitations

- Firefly III 6.7.8 is the tested backend baseline; other versions are not established as compatible.
- Dashboard income, spending and saved-this-period values, and the income vs. expense report, follow Firefly III's classification. Loan and debt principal movements may appear as income or spending. These are not adjusted accounting statements.
- Net worth is displayed separately for each native currency. The account-balance fallback includes applicable virtual balance adjustments and may differ from Firefly III's own net worth. Combined converted net worth and converted-mode balance semantics are not yet supported/verified.
- Liability opening balances and directions are read-only after creation; the tested opening-balance PUT returned HTTP 500. Guided liability movements support same-currency accounts only. Existing liability movements cannot be edited through the generic transaction editor; use the native Firefly III interface where appropriate.
- Firefly III may renumber accounts when positions or active status change; expense and revenue accounts do not expose native positions. Changing away from a credit-card account role can clear its payment metadata in Firefly III.
- Date handling is standardized across the reviewed frontend paths, with compatibility workarounds for endpoint-specific date ranges. Live coverage remains limited to tested timezone and date configurations.
- The mobile budget-month layout fix passed fixture Chromium tests at 320, 375, 390, 768 and 1440 pixels in both themes. No new Lighthouse measurement was made for the final v1.1.0 release candidate; prior mobile performance was below target.
- Firefly III handles accounting, exchange-rate administration, recurrence execution, backups and restore. Imports use the separately installed Data Importer.
- Automated budget setup/rollover, receipt attachments and full transaction export remain outside the current scope. Report CSV export is supported.
- Reconciliation writes are opt-in and limited to eligible ordinary PHP/USD deposits, withdrawals and same-currency transfers, including supported split groups. Null titles, linked or allocated entries, foreign amounts, attachments and other unverified shapes are blocked. Correction creation and arbitrary Undo are not supported; use native Firefly III. Firefly has no established conditional-write contract, and Ledgerly cannot guarantee atomicity or exclude external writers.
- Foreign amounts on ordinary income/expenses can be added and edited for supported two-decimal currencies; saved foreign pairs cannot be removed or switched to a different currency.
- Goal linking is limited to eligible single same-currency transfers. Goal-linked transfers are read-only in Ledgerly; link notes can be set on creation but not edited.
- Advanced search uses reviewed operators and local filtering of returned journals; it cannot recover records omitted by Firefly. Saved filters are browser-local, unencrypted and connection-specific. Cloning excludes existing identifiers and allocations.
- Bulk operations are bounded, confirmed and non-atomic; the unrestricted native account-wide move endpoint is not exposed.
- Full native-UI parity and converted-mode contract verification remain future work. Historical v1.3.0 synthetic closed-panel Lighthouse medians were 100/77 for transactions (desktop/mobile) and 99/66 for account detail. The v1.4.0 UI-development mobile exceptions, outstanding C5 comparability and final 90+ target are described in [release notes](RELEASE-NOTES.md).
- Chromium E2E results do not establish full cross-browser compatibility or backend accounting correctness.

## About, license and contributions

Ledgerly is a solo indie open-source project, developed with AI-assisted coding, documentation and testing, and tested by its maintainer. Feedback and bug reports are welcome. Please use fictional data when reporting issues, and never include a PAT, private configuration or real financial records.

Ledgerly's original code is licensed under [GNU AGPLv3 only](LICENSE) (`AGPL-3.0-only`). Third-party material retains its applicable terms; see [copyright and license scope](COPYRIGHT.md), [third-party notices](THIRD-PARTY-NOTICES.md) and [Firefly API provenance](lib/firefly/generated/UPSTREAM.md). The matching source and build instructions are available in this repository for each release. Thank you to the Firefly III developers and the open-source projects that make Ledgerly possible.

[Changelog](CHANGELOG.md) · [Specification](SPEC.md) · [Security](SECURITY.md) · [Issues](https://github.com/VCodeRuss/ledgerly/issues)

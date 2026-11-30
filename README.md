# Ledgerly

**A modern, self-hosted web interface for Firefly III.**

Ledgerly gives Firefly III a redesigned dashboard, responsive navigation and a consistent light and dark interface. Manage your finances through the Firefly III REST API while keeping your existing accounts, transactions and database. Ledgerly has no financial database of its own; Firefly III remains responsible for accounting and balances.

> Ledgerly is an unofficial, independent project and is not affiliated with or endorsed by Firefly III. **An existing Firefly III installation is required.** Tested backend: **Firefly III 6.7.8** (REST API v1). Back up your Firefly III installation before trying any new frontend; start with a disposable instance if possible.

[![Listed in Firefly III Docs](https://shields.io)](https://firefly-iii.org)

[![License: AGPL v3](https://img.shields.io/badge/license-AGPLv3-blue)](LICENSE) [Releases](https://github.com/VCodeRuss/ledgerly/releases) · [Docker package](https://github.com/VCodeRuss/ledgerly/pkgs/container/ledgerly) · [Report an issue](https://github.com/VCodeRuss/ledgerly/issues)

## Screenshots

| Light mode | Dark mode |
| --- | --- |
| [![Ledgerly dashboard in light mode](docs/screenshots/dashboard-desktop-light.png)](docs/screenshots/dashboard-desktop-light.png) | [![Ledgerly dashboard in dark mode](docs/screenshots/dashboard-desktop-dark.png)](docs/screenshots/dashboard-desktop-dark.png) |

<details>
<summary>Mobile screenshots</summary>

| Light mode | Dark mode |
| --- | --- |
| ![Ledgerly mobile dashboard in light mode](docs/screenshots/dashboard-mobile-light.png) | ![Ledgerly mobile dashboard in dark mode](docs/screenshots/dashboard-mobile-dark.png) |

</details>

All screenshots use fictional demo data.

## Quick start with Docker

You need Docker with Compose v2, a reachable Firefly III server and a Firefly III Personal Access Token (PAT). No source checkout, Node.js installation or local image build is needed. The Docker image is available for Linux AMD64 and ARM64 through GitHub Container Registry.

### 1. Create `compose.yaml`

In a new, empty directory, save this file:

```yaml
services:
  ledgerly:
    image: ghcr.io/vcoderuss/ledgerly:1.0.1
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
- Accounts, income, expenses, split transactions and transfers.
- Multi-currency transfers, custom currency management and per-currency net worth.
- Categories, tags, budgets, subscriptions and savings goals.
- Recurring transaction schedules, rules, reports and report CSV export.
- Optional link to the separately installed Firefly III Data Importer.
- Docker deployment with demo mode disabled by default and non-root runtime.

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

The quick start deliberately publishes only the Ledgerly web port on host loopback. HTTP is allowed for loopback access only. For remote access, use a trusted HTTPS reverse proxy, set `LEDGERLY_ORIGIN` to the exact browser-facing HTTPS origin (including any nonstandard port) and preserve the original Host and Origin headers. Keep Firefly's upstream connection secured as well when it crosses an untrusted network.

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

Ledgerly handles the PAT on the server and stores it in an authenticated-encrypted, HttpOnly, SameSite=Strict session cookie (Secure on HTTPS). The session is browser-held, not a plaintext token accessible to JavaScript. Writes require the configured origin; API forwarding uses a method and path allowlist and a single trusted upstream. Production pages use a nonce-based CSP. The image runs as a non-root user, excludes the Ledgerly seed script and does not include npm/Yarn tooling. Production Compose forces demo mode off and does not inject a managed PAT.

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

Automated browser tests use isolated synthetic data and do not require your Firefly III PAT. See [e2e/README.md](e2e/README.md):

```sh
npm ci --prefix e2e --no-audit --no-fund
npm run --prefix e2e install:browser
npm run --prefix e2e test:fixture
npm run --prefix e2e test
```

The v1.0.0 clean-checkout run passed 12/12 Chromium scenarios against synthetic fixtures. The v1.0.1 hardened local image built successfully, ran as UID 1000 with demo disabled, and the local Trivy scan reported zero secrets and zero fixable high/critical findings at the time of the scan. Remaining upstream vulnerabilities are not necessarily absent or harmless. See [image preflight notes](docs/image-preflight.md) and [publishing notes](PUBLISHING.md). Multi-architecture GHCR build and anonymous installation are verified separately from the local build.

</details>

## Known limitations

- Firefly III 6.7.8 is the tested backend baseline; other versions are not established as compatible.
- Net worth is displayed separately for each native currency, not combined through exchange-rate conversion. When native summaries cannot be verified, Ledgerly explicitly labels the account-balance fallback.
- Simulated mobile Dashboard Lighthouse performance was 77 in v1.0.0 (below the target of 90); desktop was reported as 99. A minor mobile budget-month input truncation was also observed. No new performance measurement was made for v1.0.1.
- Firefly III handles accounting, exchange-rate administration, recurrence execution, backups and restore. Imports use the separately installed Data Importer.
- Automated budget setup/rollover, reconciliation, receipt attachments and full transaction export are outside the current scope. Report CSV export is supported.
- Chromium E2E results do not establish full cross-browser compatibility or backend accounting correctness.

## About, license and contributions

Ledgerly is a solo indie open-source project, developed with AI-assisted coding, documentation and testing, and tested by its maintainer. Feedback and bug reports are welcome. Please use fictional data when reporting issues, and never include a PAT, private configuration or real financial records.

Ledgerly's original code is licensed under [GNU AGPLv3 only](LICENSE) (`AGPL-3.0-only`). Third-party material retains its applicable terms; see [copyright and license scope](COPYRIGHT.md), [third-party notices](THIRD-PARTY-NOTICES.md) and [Firefly API provenance](lib/firefly/generated/UPSTREAM.md). The matching source and build instructions are available in this repository for each release. Thank you to the Firefly III developers and the open-source projects that make Ledgerly possible.

[Changelog](CHANGELOG.md) · [Specification](SPEC.md) · [Security](SECURITY.md) · [Issues](https://github.com/VCodeRuss/ledgerly/issues)

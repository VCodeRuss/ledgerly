# Ledgerly

Ledgerly is a self-hosted Next.js frontend for an existing, unmodified Firefly III server. Firefly III is the source of truth for financial data and accounting. The frontend uses its REST API and has no database of its own. The development and owner-tested backend baseline is Firefly III 6.7.8 (REST API v1). Compatibility with other versions is not established. Ledgerly is an independent project and is not affiliated with or endorsed by Firefly III. See `SPEC.md` (revision 1.3) for scope and acceptance criteria.

## Release status

Version **1.0.0** is Ledgerly’s initial source-release version. The owner’s Windows clean-checkout run on 28 November 2026 passed all 12 automated Chromium scenarios against isolated synthetic fixtures (1.1 minutes). This is not certification of stock Firefly III accounting, Docker deployment or every browser. See [release notes](RELEASE-NOTES.md), [release gate](RELEASE-CHECKLIST.md) and [third-party notices](THIRD-PARTY-NOTICES.md).

Ledgerly covers accounts, transactions, categories/tags, budgets, subscriptions, goals, recurring schedules, rules, reports and currency management. Firefly III remains the authority for balances and transaction effects. Native-currency net worth is not combined across currencies; when native summaries cannot be verified, Ledgerly labels its account-balance fallback separately. Bank import uses the separately installed Data Importer; backend administration, exchange-rate administration, backups and restore stay in Firefly III or its native tooling. Automated budget setup/rollover, reconciliation, receipt attachments and full transaction export are deferred (report CSV export remains in scope).

## License

Ledgerly’s original code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`). See [copyright and license scope](COPYRIGHT.md), [third-party notices](THIRD-PARTY-NOTICES.md) and the [vendored Firefly API provenance](lib/firefly/generated/UPSTREAM.md). Upstream and other third-party material retains its applicable terms and notices. Ledgerly is provided without warranty as described in the license.

The first release is intended for source distribution with local Docker build instructions, not a prebuilt registry image or a hosted public instance. Before distributing compiled assets or a container image, or operating a remote service, review the applicable notices and corresponding-source obligations, including access to the exact deployed source for remote users as required. A public deployment must identify the exact corresponding source and provide the required notices and source access. Private configuration, tokens and financial records must never be published. See the release gate for current acceptance status.

## Production with Docker

Requirements: Docker Desktop (Linux containers, Compose v2 / BuildKit), an existing reachable Firefly III installation, and a clean copy of the complete Ledgerly source including `package-lock.json` and `lib/firefly/generated/`. Node.js 22.12+ is required on the host for the optional configuration initializer and local checks; no host npm installation is necessary for Docker. Docker needs internet access to fetch the base image and locked npm dependencies. Run all commands from the directory containing `package.json` and `Dockerfile`.

The production project is named `ledgerly-prod`; it contains only Ledgerly. It does not install, start, stop, upgrade, migrate, reseed or back up Firefly III or its database. The only published port is Ledgerly's web port, bound to host loopback by default. The runtime contains the Next.js standalone server, its traced dependencies and static assets, not a development source tree. The Docker build opts into standalone output; existing local `npm run dev`, `npm run build` and `npm start` workflows remain unchanged. Demo mode is forced off in production Compose. No seed script is sent to the build or copied into the runtime.

### 1. Configure a private environment

Choose one networking option. Keep `.env.prod` private, outside Git and archives. The initializer creates it only if absent, generates a random 64-character hexadecimal session key and never rewrites existing configuration. Do not copy `.env.local` or `.env.dev` into the image, or use any of your real financial data for testing. `.env.example` describes the supported options and contains no usable secret.

**A. Windows Docker Desktop with a host-accessible Firefly III**

```powershell
node scripts/init-prod-env.mjs
$prod = @('--env-file', '.env.prod', '-f', 'docker-compose.prod.yml')
```

Review `.env.prod` locally in an editor. The generated settings are `LEDGERLY_ORIGIN=http://127.0.0.1:3001`, `LEDGERLY_PORT=3001`, `FIREFLY_URL=http://host.docker.internal:8080`, `FIREFLY_PUBLIC_URL=http://localhost:8080`, and an empty `DATA_IMPORTER_URL`. Adjust the addresses for your existing backend. `FIREFLY_URL` is server-to-server; `FIREFLY_PUBLIC_URL` is the exact browser-facing address shown on the Connect screen. Do not use `localhost` for the upstream inside the Ledgerly container: that points back to Ledgerly itself. Docker Desktop provides `host.docker.internal`; a loopback-only published Firefly III port might not be reachable through it. Use option B if so; do not expose the backend more broadly to fix connectivity.

**B. Shared Docker network (recommended for the existing disposable Windows stack)**

Ensure your existing Firefly III and MariaDB services are already running using your normal launcher. Inspect the existing network without changing it:

```powershell
docker network inspect ledgerly-dev_default --format '{{.Name}}'
node scripts/init-prod-env.mjs --dev-network
$prod = @('--env-file', '.env.prod', '-f', 'docker-compose.prod.yml', '-f', 'docker-compose.prod.network.yml')
```

The `--dev-network` initializer sets `FIREFLY_URL=http://firefly:8080` and `LEDGERLY_FIREFLY_NETWORK=ledgerly-dev_default`; the public URL remains `http://localhost:8080`. This matches the provided `docker-compose.dev.yml`. If `.env.prod` already exists, review the settings and explicitly select this upstream/network yourself if necessary; the initializer will not change the file. For another existing installation, use its actual network name and Firefly service DNS name. The overlay attaches Ledgerly to that external network; it does not create or remove the network. Use the same `$prod` arguments for all subsequent commands, including stop/restart. On a new PowerShell session recreate the appropriate `$prod` variable.

**Configuration notes:** Compose shell environment variables take precedence over the env file. Check for conflicting `LEDGERLY_SESSION_SECRET`, `LEDGERLY_ORIGIN`, `LEDGERLY_PORT`, `FIREFLY_URL`, `FIREFLY_PUBLIC_URL`, `DATA_IMPORTER_URL` and `LEDGERLY_FIREFLY_NETWORK` values in your shell; use a clean shell without conflicting overrides. Do not print the secret or share `docker compose config` output or container environment dumps. Only the explicit settings in the production Compose environment are injected at runtime; it does not pass `FIREFLY_TOKEN`, backend credentials or the whole env file. The existing non-container managed-token mode is not enabled by this deployment. Keep the same session secret, trusted upstream and browser origin across restarts to preserve an unexpired browser session. Changing the secret or upstream requires reconnecting. A browser session lasts up to seven days. On Windows, restrict access to the private env file via your user account's ACLs; on Unix keep it owner-readable only.

### 2. Build and start

If the development Ledgerly service is already using port 3001, stop **only** that service, leaving Firefly III, MariaDB, the network and all volumes intact:

```powershell
docker compose --env-file .env.dev -f docker-compose.dev.yml stop ledgerly
```

If your launcher instead started a native Node server, stop that server normally (Ctrl+C in its terminal). Skip the development stop command on other installations. Confirm the configured upstream is the disposable instance for acceptance testing. Do not run seed or migration commands. In the same PowerShell session as step 1:

```powershell
docker compose @prod config --quiet
docker compose @prod config --services
docker compose @prod build ledgerly
docker compose @prod up -d --no-build ledgerly
docker compose @prod ps
docker compose @prod logs --tail 60 ledgerly
```

Stop on any command failure. `config --services` should list only `ledgerly`. Wait until the service is running and healthy (the healthcheck checks only the local Connect page, not Firefly authentication). Open exactly `http://127.0.0.1:3001` for the default setup. The strict host validation deliberately rejects different hostnames, including `localhost:3001`, unless configured. Use the prefilled public Firefly address and your existing disposable instance's Personal Access Token, entered only in the Connect form. Do not paste it in chat, commands or screenshots. Connect and open the dashboard; confirm the backend version and existing records.

If connection fails, confirm the upstream from inside the running container using an unauthenticated read of the backend's root URL (no PAT or financial data):

```powershell
docker compose @prod exec -T ledgerly node -e "fetch(process.env.FIREFLY_URL,{redirect:'manual'}).then(r=>console.log('Upstream HTTP status:',r.status)).catch(()=>{console.error('Upstream unreachable');process.exitCode=1})"
```

An HTTP response demonstrates reachability only, not successful API authentication. An upstream using a different base path or HTTPS must have a valid URL and trusted certificate. If Windows host routing fails, use the shared network option instead. Never disable TLS verification.

### 3. Restart, update and stop

```powershell
docker compose @prod restart ledgerly
docker compose @prod ps
```

Reload the same browser after the service becomes healthy. The session is encrypted in a browser cookie; there is no Ledgerly data volume to restore. A normal restart retains existing financial records because they reside in Firefly III.

If you explicitly change `.env.prod`, recreate Ledgerly to apply the new environment (a simple restart does not reload it):

```powershell
docker compose @prod up -d --no-build --force-recreate ledgerly
```

For an approved source update, preserve `.env.prod` and rebuild only Ledgerly:

```powershell
docker compose @prod build ledgerly
docker compose @prod up -d --no-build ledgerly
```

Stop, or remove only the Ledgerly production container and its private Compose network, with:

```powershell
docker compose @prod stop ledgerly
# Optional removal of the Ledgerly-only production project:
docker compose @prod down
```

Neither command removes the external Firefly network or volumes. Never use `down -v`, volume pruning, a Firefly upgrade or a database migration as part of this procedure. If returning to the existing development service, first stop production to release port 3001, then use your existing launcher (or `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --no-deps ledgerly`).

### HTTPS and security

Loopback HTTP is permitted only for local use. For non-loopback access, terminate HTTPS at a trusted reverse proxy on the host and set `LEDGERLY_ORIGIN` to the exact public HTTPS origin (including a nonstandard port if used), e.g. `https://ledgerly.example.invalid`. Keep the Ledgerly port bound to loopback; configure the host reverse proxy to forward to `http://127.0.0.1:3001`. Example Nginx location inside an already configured TLS virtual host:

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

Preserve the original browser `Host` and `Origin` headers and never override the app's CSP or cache-control. The proxy must not log POST bodies or cookies. Redirect HTTP to HTTPS at the proxy; configure a trusted certificate and restrict access to trusted users. This is a host reverse-proxy example, not another Compose service. A containerized reverse proxy would need its own shared network and upstream address, not its own loopback. Secure the Firefly III upstream transport as well when crossing an untrusted network. Do not publish database or backend ports to the internet.

The existing session uses authenticated encryption and HttpOnly, SameSite=Strict cookies (`Secure` and `__Host-` prefix on HTTPS). The token is submitted directly to the server and is not returned to browser JavaScript. The encrypted session cookie is browser-held, not a plaintext PAT. Exact origin checks guard writes, the proxy restricts methods/paths to a predefined Firefly III API surface and refuses arbitrary upstreams or redirects. The production page CSP is nonce-based; runtime browser console/CSP verification remains required. Revoke a PAT within Firefly III if it is compromised; clearing the cookie alone does not revoke it. Never enable an unattended shared token on a publicly accessible server.

### Firefly III operations

**Recurring transactions:** Ledgerly edits schedules; Firefly III creates the actual transactions. Set up a daily scheduled task on the existing Firefly III host, even when Ledgerly is stopped. Follow [Firefly III's official cron guide](https://github.com/firefly-iii/docs/blob/main/docs/docs/how-to/firefly-iii/advanced/cron.md) for your version. Use the native CLI (for a Docker installation, run `php /var/www/html/artisan firefly-iii:cron` inside the existing Firefly container as its web user, normally `www-data`), or its officially documented authenticated cron mechanism. Schedule it once daily in the backend's timezone (e.g. 03:00), enable missed-run handling as appropriate and verify scheduler exit codes and recurrence creation in the disposable instance. For the existing Windows disposable setup, `scripts/firefly-cron.bat` already runs the native recurrence task. You can use Windows Task Scheduler with that batch file as the action, the project directory as Start in, and a daily trigger. Do not modify the batch file, expose a cron token, use forced dates or run cron against real data for acceptance testing. Ledgerly never runs this command automatically.

**Backups:** follow [Firefly III's official backup guide](https://github.com/firefly-iii/docs/blob/main/docs/docs/how-to/firefly-iii/advanced/backup.md). Back up the database using the database's supported consistent backup/dump procedure (e.g. MariaDB `mariadb-dump`, PostgreSQL `pg_dump`, or a consistent SQLite backup), plus uploads, private configuration, the backend `APP_KEY` and other required secrets. Keep encrypted backups away from the source tree/image and test recovery only on an isolated instance. Do not copy an active database volume as though it were a consistent backup. Firefly III CSV export is not a database backup. Ledgerly has no backup engine or restore UI and never receives database credentials.

**Data Importer:** install and administer [Firefly III Data Importer](https://docs.firefly-iii.org/) separately if desired. Set `DATA_IMPORTER_URL` in `.env.prod` to its browser-facing HTTP(S) URL, without embedded credentials, query strings, fragments or secrets in the path. Use HTTPS outside loopback. Recreate Ledgerly using step 3. The optional Open Data Importer link appears in Settings → Firefly III connection when a valid URL is configured and the app is not in demo mode. Empty/invalid values hide the link; it opens a separate tab without sending Ledgerly credentials or referrer. Ledgerly does not contact, install, bundle or perform imports through this service.

### Acceptance checks (disposable instance only)

Run the following after startup. The expected outcomes below are acceptance criteria, not reported test results.

```powershell
docker compose @prod config --services
docker compose @prod port ledgerly 3000
docker compose @prod exec -T ledgerly node -e "const fs=require('node:fs'),path=require('node:path');const bad=fs.readdirSync('/app',{recursive:true}).filter(p=>path.basename(p)==='seed.mjs'||path.basename(p)==='.env'||path.basename(p).startsWith('.env.'));console.log('Runtime UID:',process.getuid(),'Forbidden paths:',bad.length);if(process.getuid()===0||bad.length)process.exitCode=1"
docker compose @prod exec -T ledgerly node -e "console.log('DEMO='+process.env.DEMO);console.log('Managed token present: '+Boolean(process.env.FIREFLY_TOKEN))"
curl.exe -s -o NUL -w '%{http_code}' -X POST http://127.0.0.1:3001/api/ff/transactions
curl.exe -s -o NUL -w '%{http_code}' -H 'Host: untrusted.invalid' http://127.0.0.1:3001/
curl.exe -s -o NUL -D - http://127.0.0.1:3001/
```

For the default loopback setup expect only `ledgerly`, port `127.0.0.1:3001`, a non-root UID, no seed/private env files, `DEMO=0`, managed token absent, 403 for both deliberately rejected requests, and a page CSP containing a nonce and no production `unsafe-eval`. The POST intentionally omits Origin, has no payload or credentials, and must not reach Firefly III. The runtime file check prints counts only. The last command uses a fresh unauthenticated request; do not share cookie or authentication headers. For HTTPS, test through the public URL and verify the Secure cookie in browser developer tools without copying its value.

- [ ] Connect with the disposable PAT and verify dashboard, accounts and transactions load.
- [ ] Record a few existing disposable account balances, record IDs/counts and recent transactions privately; do not create or delete anything just to test packaging.
- [ ] Restart Ledgerly, refresh the same browser, verify the unexpired session and the same existing records (allow for scheduled backend changes). Verify Firefly III and MariaDB remain running on their existing volumes.
- [ ] Inspect the page headers and browser console; check for blocked scripts/styles, missing assets, hydration errors and unexpected upstream requests. Check desktop/mobile and light/dark presentation. Existing CSP compatibility still needs a live browser check; do not weaken security headers to silence errors.
- [ ] Verify an empty importer configuration shows no link. Explicitly configure a harmless browser-facing test URL or your separately deployed disposable importer, recreate Ledgerly and verify the link opens in a new tab; restore the empty value and recreate if desired. Never include tokens in that URL.
- [ ] Verify cron scheduling with Ledgerly stopped, only against the disposable instance; check Firefly III's own scheduler result.
- [ ] Clean-checkout test: use a separate folder containing the complete source (no `.env*` other than `.env.example`, no local caches or volumes). Stop the first production instance, use a fresh PowerShell session, follow steps 1–3 against the same disposable backend and confirm login and existing-data preservation. Do not copy the first installation's secrets. Clean checkout has its own session key; reconnect as needed. Do not run two instances on the same port. Both copies use `ledgerly-prod`; stop the test instance before restarting the original.
- [ ] Verify the complete source candidate and its manifest; it is a separate checkout, not an incremental update. Review image content and scan the repository/Git history for secrets before public release. Do not publish or tag yet.

### Known limitation — v1.0 mobile performance

Previously reported dashboard Lighthouse performance was 77 on simulated mobile, below the specification target of 90. Desktop performance and accessibility were reported as passing. Remaining mobile overhead is principally main-thread/JavaScript work and dashboard loading. This below-target mobile score is accepted for v1.0 only when documented; the 90 target itself is unchanged. No new Lighthouse audit was run for this packaging task. No further speculative performance or API changes were made. The final publication gate must record the exception and any remaining verification results.

## Local development

Keep the existing launcher, `docker-compose.dev.yml`, `.env.dev`, `.env.local` and named volumes. Existing disposable Docker services are Ledgerly (`127.0.0.1:3001`), Firefly III (`localhost:8080`) and MariaDB. Do not use production Compose to initialize development data. The existing seed tool is for explicit disposable development use only; never run it as part of production setup.

For native local development, install locked dependencies with Node.js 22.12+ and npm, then use the existing private configuration (the session initializer only adds a missing secret):

```powershell
npm ci
node scripts/init-session-env.mjs
npm run check:copy
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

For native development, configure `LEDGERLY_ORIGIN` to match the exact URL/port used and `FIREFLY_URL` to reach the disposable backend from the host. Do not start the native server on a port already in use. `npm run build` followed by `npm start` remains supported for a non-Docker local production compilation. The Dockerfile uses Next.js [standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) and copies the generated `.next/static` directory alongside the traced server. The current source has no `public/` directory; a future release adding static public assets must explicitly include and copy them.

## End-to-end verification (T4.4)

Use the isolated Playwright test runner described in [e2e/README.md](e2e/README.md). It builds and tests a private temporary copy of Ledgerly, uses only fictional in-memory records and existing read-only demo data, and does not require your Firefly III token or Docker stack. Stock Firefly III and Docker acceptance remain separate disposable-instance checks; do not treat synthetic fixture results as evidence of live backend compatibility.

```powershell
npm ci --prefix e2e --no-audit --no-fund
npm run --prefix e2e install:browser
npm run --prefix e2e test:fixture
npm run --prefix e2e test
```

## Release screenshots

Use the isolated demo screenshot procedure in [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md#demo-screenshots). The four reviewed Dashboard images below use fictional demo data. Budget captures are omitted because of minor month-input display issues. Never use images from a connected ledger or test traces. The mobile performance exception above is unchanged.

### Desktop

![Dashboard in light mode, desktop](docs/screenshots/dashboard-desktop-light.png)

![Dashboard in dark mode, desktop](docs/screenshots/dashboard-desktop-dark.png)

### Mobile

| Light | Dark |
| --- | --- |
| ![Dashboard in light mode, mobile](docs/screenshots/dashboard-mobile-light.png) | ![Dashboard in dark mode, mobile](docs/screenshots/dashboard-mobile-dark.png) |

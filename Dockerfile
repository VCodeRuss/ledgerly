# syntax=docker/dockerfile:1
FROM node:22.24.0-trixie-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --engine-strict --no-audit --no-fund

FROM node:22.24.0-trixie-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 LEDGERLY_STANDALONE=1 DEMO=0
COPY --from=dependencies /app/node_modules ./node_modules
# .dockerignore allows only the application/build inputs. No private env or seed.
COPY . .
# The build is independent of any running Firefly III installation.
RUN --network=none npm run build
# Prune the unused native optimizer BEFORE any standalone bytes enter runtime layers.
RUN --network=none node scripts/runtime-packaging.mjs prune
RUN --network=none node scripts/collect-license-notices.mjs /app /app/.release-notices

# Use a clean matching Debian base so npm/Yarn are never included in runtime layers.
FROM debian:trixie-slim AS runtime
RUN apt-get update && apt-get upgrade -y && \
    apt-cache policy libc6 libc-bin libssl3t64 openssl openssl-provider-legacy && \
    apt-get install -y --no-install-recommends libc6 libc-bin ca-certificates libstdc++6 libatomic1 libssl3t64 openssl openssl-provider-legacy && \
    for pkg in libc6 libc-bin; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$pkg")" ge 2.41-12+deb13u6 || exit 1; \
    done && \
    for pkg in libssl3t64 openssl openssl-provider-legacy; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$pkg")" ge 3.5.10-1~deb13u1 || exit 1; \
    done && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd --gid 1000 node && useradd --uid 1000 --gid node --create-home --shell /usr/sbin/nologin node
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
COPY --from=builder /usr/local/LICENSE /usr/share/doc/ledgerly/node-LICENSE.txt
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DEMO=0 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# Retain project and upstream attribution and installed package notices.
COPY --from=builder /app/LICENSE /app/COPYRIGHT.md /app/THIRD-PARTY-NOTICES.md /usr/share/doc/ledgerly/
COPY --from=builder /app/licenses/ /usr/share/doc/ledgerly/licenses/
COPY --from=builder /app/lib/firefly/generated/UPSTREAM.md /usr/share/doc/ledgerly/firefly-api-UPSTREAM.md
COPY --from=builder --chown=node:node /app/scripts/provision-reconciliation-store.mjs /app/provision-reconciliation-store.mjs
COPY --from=builder /app/.release-notices/ /usr/share/doc/ledgerly/npm/
COPY --from=builder /app/scripts/runtime-packaging.mjs /usr/share/doc/ledgerly/runtime-packaging.mjs
RUN --network=none node /usr/share/doc/ledgerly/runtime-packaging.mjs index
# Fail the build if private environment files or the Ledgerly seed are traced.
RUN node --version && \
    test ! -e /usr/local/lib/node_modules/npm && ! command -v npm && ! command -v yarn && \
    test ! -e /app/scripts/seed.mjs && \
    test -z "$(find /app -type f \( -name '.env' -o -name '.env.*' \) -print -quit)" && \
    mkdir -p /app/.next/cache /app/reconciliation /app/reconciliation-checkpoint && chown node:node /app/.next/cache /app/reconciliation /app/reconciliation-checkpoint && chmod 700 /app/reconciliation /app/reconciliation-checkpoint
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=8s --start-period=30s --retries=3 CMD ["node", "-e", "const http=require('node:http'); const req=http.get({hostname:'127.0.0.1',port:3000,path:'/',headers:{Host:new URL((process.env.LEDGERLY_ORIGIN || 'http://localhost:3000').split(',')[0].trim()).host}},res=>{res.resume();process.exit(res.statusCode===200?0:1)});req.on('error',()=>process.exit(1));req.setTimeout(5000,()=>{req.destroy();process.exit(1)})"]
CMD ["node", "server.js"]

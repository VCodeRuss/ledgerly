# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --engine-strict --no-audit --no-fund

FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 LEDGERLY_STANDALONE=1 DEMO=0
COPY --from=dependencies /app/node_modules ./node_modules
# .dockerignore allows only the application/build inputs. No private env or seed.
COPY . .
# The build is independent of any running Firefly III installation.
RUN --network=none npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DEMO=0 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# Fail the build if private environment files or the Ledgerly seed are traced.
RUN test ! -e /app/scripts/seed.mjs && \
    test -z "$(find /app -type f \( -name '.env' -o -name '.env.*' \) -print -quit)" && \
    mkdir -p /app/.next/cache && chown node:node /app/.next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]

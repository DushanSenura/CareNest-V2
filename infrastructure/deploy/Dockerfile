# Images for the API, web app, background worker, database migrations and backups.
# Build from the repository root:  docker build -f infrastructure/deploy/Dockerfile --target api .
# No secret is needed or accepted at build time.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS build
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
ARG BUILD_ID=""
ENV NODE_ENV=production NEXT_OUTPUT=standalone BUILD_ID=$BUILD_ID
RUN pnpm db:generate && pnpm build
# `migrate` keeps the development tools, which include the migration command.
RUN pnpm --filter @carenest/api deploy --legacy --prod /out/api \
 && pnpm --filter @carenest/worker deploy --legacy --prod /out/worker \
 && pnpm --filter @carenest/api deploy --legacy /out/migrate

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Applies committed migrations, once, before a new version starts. It runs where there is no
# route outside, so nothing may be fetched when it starts.
FROM runtime AS migrate
COPY --from=build /out/migrate ./
COPY --from=build /repo/apps/api/prisma ./prisma
COPY --from=build /repo/apps/api/prisma.config.ts ./
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM runtime AS api
COPY --from=build /out/api ./
USER node
ENV API_HOST=0.0.0.0
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD wget -q -O /dev/null http://127.0.0.1:4000/api/v1/health/ready || exit 1
CMD ["node", "dist/main.js"]

FROM runtime AS worker
COPY --from=build /out/worker ./
USER node
CMD ["node", "dist/main.js"]

FROM runtime AS web
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
ENV HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/offline.html || exit 1
CMD ["node", "apps/web/server.js"]

# The API image with PostgreSQL's own tools, matching the database's major version.
FROM api AS backup
USER root
RUN apk add --no-cache postgresql17-client && mkdir -p /backups && chown node:node /backups
USER node
ENV BACKUP_MODE=direct BACKUP_DIR=/backups
HEALTHCHECK NONE
# Daily: database, restore check, then stored files. A failure is recorded and tried again.
CMD ["sh", "-c", "while true; do node dist/scripts/backup.js && node dist/scripts/backup.js verify; node dist/scripts/backup.js objects; sleep 86400; done"]

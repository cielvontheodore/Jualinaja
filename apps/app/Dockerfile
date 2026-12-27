FROM node:24-alpine AS build

RUN corepack enable
WORKDIR /repo

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @jualinaja/app build

FROM caddy:2-alpine
COPY --from=build /repo/apps/app/dist /srv
ARG CADDYFILE=infra/Caddyfile
COPY ${CADDYFILE} /etc/caddy/Caddyfile

FROM node:24-alpine

RUN corepack enable
WORKDIR /repo

COPY . .
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@jualinaja/api", "start"]

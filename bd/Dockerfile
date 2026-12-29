# The shared copy of Prospect Map. Everything it keeps is under /data, which has to be a disk that stays.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
ENV PLATFORM_DATA=/data/platform MAIL_DATA=/data PROSPECT_DB=/data/prospects.db
COPY --from=build /app ./
CMD ["sh", "-c", "exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p ${PORT:-3100}"]

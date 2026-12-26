# Multi-workspace API image (built from the repository root)
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./
COPY apps/api/package*.json apps/api/
COPY apps/web/package*.json apps/web/
COPY packages/shared/package*.json packages/shared/
RUN npm ci

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run db:generate \
 && npm run build -w @teamflow/shared \
 && npm run build -w @teamflow/api

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["sh", "-c", "npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma && node apps/api/dist/index.js"]

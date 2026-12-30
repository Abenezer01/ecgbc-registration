# Stage 1: Install dependencies
FROM node:22 AS dependencies
WORKDIR /usr/src/app

# Install pnpm
RUN npm install -g pnpm@9
RUN npm install -g tsx

COPY package.json pnpm-lock.yaml* .npmrc* ./
COPY prisma ./prisma/ 

RUN pnpm install --no-frozen-lockfile --config.blockExoticSubdeps=false --config.dangerouslyAllowAllBuilds=true
RUN pnpm exec prisma generate

# Stage 2: Builder
FROM node:22 AS builder
WORKDIR /usr/src/app

# Install pnpm in this stage as well
RUN npm install -g pnpm@9

# Copy dependencies (including generated prisma client)
COPY --from=dependencies /usr/src/app/node_modules ./node_modules

# Copy the entire source code, which includes the prisma directory
COPY . . 
# After this 'COPY . .', /usr/src/app/prisma should exist in this 'builder' stage

# Optional: If your build process specifically needs Prisma Client types regenerated with full source
# RUN pnpm exec prisma generate 

RUN npm run build
RUN ls -la /usr/src/app/prisma 
RUN ls -la /usr/src/app/
# Stage 3: Runner - Production image
FROM node:22 AS runner
WORKDIR /usr/src/app

ENV NODE_ENV=production
# Install OpenSSL for Prisma, chromium for Puppeteer, and mysql-client for backups
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    chromium \
    fonts-freefont-ttf \
    default-mysql-client \
    ghostscript \
    qpdf \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
RUN npm install -g tsx
# RUN addgroup -S appgroup && adduser -S appuser -G appgroup
# USER appuser

COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/src ./src
COPY --from=builder /usr/src/app/public ./public
RUN mkdir -p /usr/src/app/backups /usr/src/app/.preview-cache
COPY --from=dependencies /usr/src/app/node_modules ./node_modules

# Now, copy prisma from the builder stage where it was copied by 'COPY . .'
COPY --from=builder /usr/src/app/prisma ./prisma 
COPY --from=builder /usr/src/app/package.json ./
COPY --from=builder /usr/src/app/pnpm-lock.yaml ./

# Entrypoint: runs prisma db push then starts the app
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN sed -i 's/\r$//' ./docker-entrypoint.sh && chmod +x ./docker-entrypoint.sh

EXPOSE 8080
ENTRYPOINT ["./docker-entrypoint.sh"]
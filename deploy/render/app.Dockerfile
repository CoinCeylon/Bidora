FROM alpine:3.20 AS compact
WORKDIR /work
ADD --checksum=sha256:883166d4f9aff4eca22173728335d6697dc5ff00ca447892905b57d903391f27 https://github.com/midnightntwrk/compact/releases/download/compactc-v0.37.0/compactc_v0.37.0_x86_64-unknown-linux-musl.zip /tmp/compact.zip
COPY contracts/bidora.compact .
RUN unzip -q /tmp/compact.zip -d /opt/compact && \
    PATH="/opt/compact:$PATH" compactc.bin bidora.compact /work/bidora

FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
COPY prisma/schema.prisma ./prisma/
RUN npm ci --omit=dev --no-audit --no-fund
COPY next.config.mjs next-env.d.ts postcss.config.mjs tailwind.config.js tsconfig.json ./
COPY public ./public
COPY src ./src
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_CARDANO_NETWORK=preprod
RUN sed -i 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma && \
    DATABASE_URL=postgresql://unused:unused@localhost:5432/bidora npm run build && rm -rf .next/cache
COPY tools/midnight-preprod/package*.json ./tools/midnight-preprod/
RUN npm --prefix tools/midnight-preprod ci --legacy-peer-deps --omit=dev --no-audit --no-fund
COPY tools/midnight-preprod/*.mjs ./tools/midnight-preprod/
COPY --from=compact /work/bidora ./contracts/managed/bidora
RUN mkdir -p tools/midnight-preprod/generated && \
    cp contracts/managed/bidora/contract/index.js tools/midnight-preprod/generated/index.js && \
    install -d -o node -g node -m 0700 /app/.next/cache /tmp/bidora
COPY scripts/seed.mjs ./scripts/seed.mjs
COPY deploy/render/*.mjs ./deploy/render/
USER node
ENV NODE_ENV=production DEMO_MODE=true BIDORA_HOSTED=true BIDORA_INVITE_ONLY=false \
    MIDNIGHT_OPERATOR_CHECKPOINT=/tmp/bidora/wallet.json \
    MIDNIGHT_PROOF_SERVER_URL=http://127.0.0.1:16300
EXPOSE 10000
CMD ["node", "deploy/render/app-start.mjs"]

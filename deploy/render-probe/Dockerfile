FROM midnightntwrk/proof-server:9.0.2@sha256:787ef99db4b4706eb14d94ad389ca45f1c09bcdf740afecb01899bfbda63dc64 AS proof_server

FROM alpine:3.20 AS compact
WORKDIR /work
ADD --checksum=sha256:883166d4f9aff4eca22173728335d6697dc5ff00ca447892905b57d903391f27 https://github.com/midnightntwrk/compact/releases/download/compactc-v0.37.0/compactc_v0.37.0_x86_64-unknown-linux-musl.zip /tmp/compact.zip
COPY contracts/bidora.compact .
RUN unzip -q /tmp/compact.zip -d /opt/compact && \
    PATH="/opt/compact:$PATH" compactc.bin bidora.compact /work/bidora && \
    echo '{"type":"module"}' > /work/bidora/package.json

FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=proof_server /nix/store/ /nix/store/
COPY --from=compact /work/bidora ./contracts/managed/bidora
COPY scripts/local-proof.mjs scripts/verify-midnight.mjs ./scripts/
COPY deploy/render-probe/probe.mjs ./deploy/render-probe/
USER node
ENV MIDNIGHT_PP=/tmp/midnight-params SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
EXPOSE 10000
CMD ["node", "deploy/render-probe/probe.mjs"]

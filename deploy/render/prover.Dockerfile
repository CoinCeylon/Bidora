FROM midnightntwrk/proof-server:9.0.2@sha256:787ef99db4b4706eb14d94ad389ca45f1c09bcdf740afecb01899bfbda63dc64 AS proof_server

FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=proof_server /nix/store/ /nix/store/
COPY deploy/render/prover.mjs deploy/render/proxy.mjs ./
USER node
ENV MIDNIGHT_PP=/tmp/midnight-params SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
EXPOSE 10000
CMD ["node", "prover.mjs"]

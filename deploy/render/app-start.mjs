import { spawn } from "node:child_process";
import { createPrivateKey } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../../scripts/seed.mjs";
import { isProofRequest, proxy } from "./proxy.mjs";

const required = {
  DATABASE_URL: /^postgres(?:ql)?:\/\//,
  BIDORA_PROVER_TOKEN: /^(?:[a-f0-9]{64}|[A-Za-z0-9+/]{43}=)$/,
  BIDORA_PRIVATE_KEY_BASE64: /^[A-Za-z0-9+/=]+$/,
  ENCRYPTION_SECRET: /^(?:[a-f0-9]{64}|[A-Za-z0-9+/]{43}=)$/,
  MIDNIGHT_CONTRACT_ADDRESS: /^[a-f0-9]{64}$/i,
};
for (const [name, pattern] of Object.entries(required)) {
  if (!pattern.test(process.env[name] ?? "")) throw new Error(`Configure ${name}.`);
}
if (process.env.BIDORA_INVITE_ONLY !== "false" && (process.env.BIDORA_ACCESS_PASSWORD?.length ?? 0) < 20) {
  throw new Error("Configure BIDORA_ACCESS_PASSWORD to enable invite-only access.");
}
const remoteProver = new URL(process.env.BIDORA_REMOTE_PROVER_URL);
if (remoteProver.protocol !== "https:" || remoteProver.username || remoteProver.password) {
  throw new Error("Configure an HTTPS BIDORA_REMOTE_PROVER_URL without credentials.");
}
const privateKey = Buffer.from(process.env.BIDORA_PRIVATE_KEY_BASE64, "base64");
if (createPrivateKey(privateKey).asymmetricKeyType !== "rsa") throw new Error("Expected an RSA workspace key.");
process.env.BIDORA_PRIVATE_KEY_PATH = "/tmp/bidora/key.pem";
await mkdir("/tmp/bidora", { recursive: true, mode: 0o700 });
await writeFile(process.env.BIDORA_PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });
delete process.env.BIDORA_PRIVATE_KEY_BASE64;

const database = new PrismaClient();
try {
  if (process.env.DEMO_MODE === "true") {
    await seedDemo(database, process.env.BIDORA_PRIVATE_KEY_PATH);
  } else {
    await database.rFQ.findFirst({ select: { id: true } });
  }
} finally {
  await database.$disconnect();
}

const authorization = "Bearer " + process.env.BIDORA_PROVER_TOKEN;
delete process.env.BIDORA_PROVER_TOKEN;
const relay = createServer((request, response) => {
  if (!isProofRequest(request)) {
    response.writeHead(404).end();
    return;
  }
  proxy(request, response, remoteProver, authorization);
});

relay.listen(16300, "127.0.0.1", () => {
  const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"], { stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => next.kill(signal));
  }
  next.on("error", (error) => { throw error; });
  next.on("exit", (code) => {
    process.exitCode = code ?? 0;
    relay.close();
    relay.closeAllConnections();
  });
});

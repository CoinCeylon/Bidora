import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { isProofRequest, proxy } from "./proxy.mjs";

const token = process.env.BIDORA_PROVER_TOKEN?.trim();
if (!/^(?:[a-f0-9]{64}|[A-Za-z0-9+/]{43}=)$/.test(token ?? "")) {
  throw new Error("Configure BIDORA_PROVER_TOKEN.");
}
const expected = Buffer.from("Bearer " + token);
const origin = new URL("http://127.0.0.1:6300");
const executable = "/nix/store/aakfv88mnizxzc6s7cq26p3q30ydq7ad-ledger-1.0.2/bin/midnight-proof-server";

const server = createServer((request, response) => {
  // Render uses this endpoint for container monitoring.
  if (request.method === "GET" && request.url === "/healthz") {
    response.writeHead(200, { "cache-control": "no-store" }).end("ok");
    return;
  }
  const received = Buffer.from(request.headers.authorization ?? "");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    response.writeHead(401, { "cache-control": "no-store" }).end("Unauthorized");
    return;
  }
  if (!isProofRequest(request)) {
    response.writeHead(404).end();
    return;
  }
  proxy(request, response, origin);
});

server.listen(Number(process.env.PORT || 10000), "0.0.0.0", () => {
  const prover = spawn(executable, ["--port", "6300", "--num-workers", "1"], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  let shuttingDown = false;
  prover.on("exit", () => {
    if (!shuttingDown) process.exitCode = 1;
    server.close();
    server.closeAllConnections();
  });
  prover.on("error", (error) => { throw error; });
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      shuttingDown = true;
      prover.kill(signal);
    });
  }
});

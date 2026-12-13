import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const proofServer = "http://127.0.0.1:6300";
const proverBinary = "/nix/store/aakfv88mnizxzc6s7cq26p3q30ydq7ad-ledger-1.0.2/bin/midnight-proof-server";
let status = { status: "starting" };
const server = createServer((request, response) => {
  const routes = {
    "/": status,
    "/healthz": { status: "ok" },
  };
  const result = request.method === "GET" && Object.hasOwn(routes, request.url)
    ? routes[request.url]
    : null;
  response.writeHead(result ? 200 : 404, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(result ?? { status: "not-found" }));
});

// The only published port serves health and a fixed test result.
server.listen(Number(process.env.PORT ?? 10000), "0.0.0.0", () => {
  const prover = spawn(proverBinary, ["--port", "6300", "--num-workers", "1"], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  const timer = setTimeout(() => {
    status = { status: "failed", phase: "timeout" };
    prover.kill();
  }, 180_000);
  timer.unref();
  prover.on("error", (error) => {
    clearTimeout(timer);
    status = { status: "failed", phase: "prover-start", code: error.code };
    console.error(error);
  });
  prover.on("exit", (code, signal) => {
    clearTimeout(timer);
    if (status.status === "starting") {
      status = { status: "failed", phase: "prover-exit", code, signal };
    }
  });
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      prover.kill(signal);
      server.close();
    });
  }
  runProbe().catch((error) => {
    if (status.status === "starting") status = { status: "failed", phase: "proof" };
    console.error(error);
  }).finally(() => {
    clearTimeout(timer);
    prover.kill();
  });
});

async function runProbe() {
  const start = performance.now();
  let version;
  while (status.status === "starting") {
    try {
      const response = await fetch(proofServer + "/version", { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        version = (await response.text()).trim();
        break;
      }
    } catch {
      // The proof server downloads parameters before it accepts requests.
    }
    await delay(1000);
  }
  if (version !== "9.0.2") throw new Error("Expected Midnight proof server 9.0.2.");
  const { localProof } = await import("../../scripts/local-proof.mjs");
  // Fixed fictional inputs. No wallet or public transaction is involved in this benchmark.
  const digest = await localProof({
    url: proofServer,
    taxHash: "11".repeat(32),
    rfq: "22".repeat(32),
    min: 80,
    score: 95,
    active: true,
  }, false, async () => {});
  const memory = await readFile("/sys/fs/cgroup/memory.peak", "utf8").catch(() => "");
  status = {
    status: "passed",
    version,
    fixture: "Bidora eligibility",
    proofDigest: digest,
    elapsedMs: Math.round(performance.now() - start),
    ...(Number(memory) > 0 ? { peakMiB: Math.ceil(Number(memory) / 1048576) } : {}),
  };
  console.log(JSON.stringify(status));
}

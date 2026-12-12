import { spawn } from "node:child_process";

export function verifyTransaction(state, transaction, seconds) {
  const header = Buffer.alloc(12);
  header.writeUInt32BE(state.length);
  header.writeBigUInt64BE(seconds, 4);
  const input = Buffer.concat([header, state, transaction]);

  return new Promise((resolve, reject) => {
    const child = spawn(
      "docker",
      [
        "exec",
        "-i",
        "bidora-verifier-builder",
        "/target/debug/bidora-midnight-verifier",
      ],
      { timeout: 30_000, windowsHide: true },
    );
    let output = "";
    let diagnostic = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      diagnostic += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && output.trim() === "VERIFIED") resolve();
      else
        reject(
          new Error(
            "Native Midnight verification failed: " + diagnostic.trim(),
          ),
        );
    });
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}

import { cp, mkdir } from "node:fs/promises";

const source = new URL("../../contracts/managed/bidora/", import.meta.url);
const generated = new URL("./generated/", import.meta.url);
const artifacts = new URL("./public/artifacts/", import.meta.url);

try {
  await mkdir(generated, { recursive: true });
  await cp(
    new URL("contract/index.js", source),
    new URL("index.js", generated),
  );
  for (const directory of ["compiler", "keys", "zkir"]) {
    await cp(new URL(directory, source), new URL(directory, artifacts), {
      recursive: true,
    });
  }
} catch (error) {
  if (error.code === "ENOENT") {
    throw new Error(
      "Compile Bidora first using scripts/setup-midnight.ps1 from the repository root.",
      { cause: error },
    );
  }
  throw error;
}

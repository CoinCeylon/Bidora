import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "output/bidorazk");
const files = new Map([
  ...["index.html", "styles.css", "walkthrough.js", "vercel.json"].map(
    (name) => [name, `showcase/${name}`],
  ),
  ["Bidora-demo.mp4", "Bidora-demo.mp4"],
]);

for (const [folder, title] of [
  ["user-guide", "User"],
  ["technical-guide", "Technical"],
]) {
  const base = `docs/${folder}`;
  for (const name of [
    "guide.html",
    `Bidora-${title}-Guide.pdf`,
    `Bidora-${title}-Guide.docx`,
  ]) {
    files.set(`${base}/${name}`, `${base}/${name}`);
  }
}
for (const folder of ["images", "examples"]) {
  const base = `docs/user-guide/${folder}`;
  const entries = await readdir(resolve(root, base), { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && /\.(?:jpg|png|pdf)$/i.test(entry.name)) {
      const path = `${base}/${entry.name}`;
      files.set(path, path);
    }
  }
}

async function verifyContents(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!prefix && entry.name === ".vercel" && entry.isDirectory()) continue;
    if (!prefix && entry.name === ".gitignore" && entry.isFile()) {
      const content = await readFile(join(directory, entry.name), "utf8");
      if (content.trim() === ".vercel") continue;
    }
    const path = prefix + entry.name;
    if (entry.isDirectory()) {
      if (![...files.keys()].some((file) => file.startsWith(path + "/")))
        throw Error(`Unexpected file or directory in showcase output: ${path}`);
      await verifyContents(join(directory, entry.name), path + "/");
    } else if (!entry.isFile() || !files.has(path)) {
      throw Error(`Unexpected file or directory in showcase output: ${path}`);
    }
  }
}

await mkdir(output, { recursive: true });
await verifyContents(output);
for (const [destination, source] of files) {
  const path = resolve(output, destination);
  await mkdir(dirname(path), { recursive: true });
  await copyFile(resolve(root, source), path);
}
console.log(`Built ${files.size} public files in ${output}`);

import { copyFile, mkdir, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const mode = process.argv[2];
if (mode !== "--public-demo" && mode !== "--invite-only") {
  throw new Error("Use --public-demo or --invite-only.");
}
const publicDemo = mode === "--public-demo";
const output = new URL(publicDemo ? "output/bidoraweb-demo/" : "output/bidoraweb-invite/", root);
const origin = "https://bidora-preprod-app.onrender.com";
const rewrite = (source, path) => ({ source, destination: origin + path });

await mkdir(output, { recursive: true });
await writeFile(new URL("robots.txt", output), "User-agent: *\nDisallow: /\n");
await writeFile(new URL("vercel.json", output), JSON.stringify({
  framework: null,
  rewrites: [
    publicDemo ? rewrite("/workspace", "/") : rewrite("/", "/"),
    rewrite("/:path*", "/:path*"),
  ],
}, null, 2) + "\n");

if (publicDemo) {
  const files = {
    "index.html": "deploy/vercel/demo/index.html",
    "demo.css": "deploy/vercel/demo/demo.css",
    "demo.js": "deploy/vercel/demo/demo.js",
    "demo-vault.svg": "public/vault.svg",
    "demo-quotation.pdf": "docs/user-guide/examples/Bidora-midnight-quotation.pdf",
  };
  await Promise.all(Object.entries(files).map(([name, source]) =>
    copyFile(new URL(source, root), new URL(name, output)),
  ));
}
console.log(output.href);

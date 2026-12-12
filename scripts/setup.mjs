import fs from "node:fs";
import { randomBytes, generateKeyPairSync } from "node:crypto";
if (!fs.existsSync(".env"))
  fs.writeFileSync(
    ".env",
    fs
      .readFileSync(".env.example", "utf8")
      .replace(
        'ENCRYPTION_SECRET=""',
        'ENCRYPTION_SECRET="' + randomBytes(32).toString("hex") + '"',
      ),
    { mode: 0o600 },
  );
if (!fs.existsSync("bidora.pem"))
  fs.writeFileSync(
    "bidora.pem",
    generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({
      type: "pkcs8",
      format: "pem",
    }),
    { mode: 0o600 },
  );
if (!fs.existsSync("prisma/dev.db"))
  fs.closeSync(fs.openSync("prisma/dev.db", "wx"));

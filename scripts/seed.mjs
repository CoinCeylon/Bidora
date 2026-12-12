import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import {
  createHash,
  randomBytes,
  publicEncrypt,
  createCipheriv,
} from "node:crypto";
const db = new PrismaClient();
const hash = (x) => createHash("sha256").update(x).digest("hex");
function documentFor(text) {
  let pdf = "%PDF-1.4\n",
    offsets = [];
  const stream = "BT /F1 16 Tf 50 710 Td (" + text + ") Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  objs.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  });
  return Buffer.from(
    pdf +
      "xref\n0 6\n0000000000 65535 f \n" +
      offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      pdf.length +
      "\n%%EOF\n",
  );
}
if (
  !(await db.rFQ.count()) &&
  readFileSync(".env", "utf8").includes('DEMO_MODE="true"')
) {
  const fixtures = [
    [
      "Enterprise laptop supply",
      "50 business laptops with three-year onsite support.",
      3,
      5,
      12,
    ],
    [
      "Office furniture procurement",
      "Ergonomic desks and chairs for the Colombo office.",
      6,
      3,
      4,
    ],
    [
      "Cloud infrastructure services",
      "Managed hosting, daily backups and monitoring.",
      9,
      4,
      6,
    ],
    [
      "Warehouse solar installation",
      "Rooftop solar installation including commissioning.",
      -1,
      3,
      18,
    ],
    [
      "Corporate printing services",
      "Annual supply of branded stationery.",
      12,
      2,
      2,
    ],
  ];
  for (const [i, [title, description, days, count, m]] of fixtures.entries()) {
    const id = "RFQ-2026-00" + (5 - i),
      createdAt = new Date(Date.now() - 86400000 * (i + 2));
    const data = {
      id,
      title,
      description,
      budgetRange: "LKR " + m + "M – " + (m + 2) + "M",
      deadline: new Date(Date.now() + days * 86400000),
      minComplianceScore: 80,
    };
    await db.rFQ.create({ data: { ...data, createdAt } });
    await db.auditEvent.create({
      data: {
        rfqId: id,
        event: "RFQ_CREATED",
        docHash: hash(JSON.stringify(data)),
        midnightProof: "",
        createdAt,
      },
    });
    for (let j = 0; j < count; j++) {
      const amount = m * 1000000 + ((j * 731 + 351) % 1490) * 1000,
        supplierName = [
          "Atlas Systems",
          "Meridian Lanka",
          "Ceylon Tech",
          "Nova Works",
          "Vertex Group",
        ][j];
      const pdf = documentFor(supplierName + " - " + id + " - LKR " + amount),
        documentHash = hash(pdf),
        midnightProofHash = hash(id + supplierName);
      const key = randomBytes(32),
        iv = randomBytes(12),
        c = createCipheriv("aes-256-gcm", key, iv);
      const encryptedPayload = Buffer.concat([
        c.update(JSON.stringify({ amount, pdf: pdf.toString("base64") })),
        c.final(),
        c.getAuthTag(),
      ]).toString("base64");
      const wrappedKey = publicEncrypt(
        { key: readFileSync("bidora.pem"), oaepHash: "sha256" },
        key,
      ).toString("base64");
      const time = new Date(+createdAt + 3600000 * (j + 1));
      await db.bid.create({
        data: {
          rfqId: id,
          supplierName,
          supplierWallet: "Demo",
          encryptedPayload,
          wrappedKey,
          iv: iv.toString("base64"),
          documentHash,
          midnightProofHash,
          createdAt: time,
        },
      });
      await db.auditEvent.create({
        data: {
          event: "BID_SEALED",
          rfqId: id,
          docHash: documentHash,
          midnightProof: midnightProofHash,
          createdAt: time,
        },
      });
    }
  }
}
await db.$disconnect();

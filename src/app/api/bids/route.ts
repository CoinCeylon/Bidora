import { db } from "@/lib/prisma";
import { hash, open } from "@/lib/crypto";
import { check, route, str, record, requestById, demo } from "@/lib/api";
export const GET = route(async (r) => {
  const rfq = await requestById(new URL(r.url).searchParams.get("rfqId") || "");
  const locked = rfq.deadline > new Date() && rfq.status !== "AWARDED";
  return (await db.bid.findMany({ where: { rfqId: rfq.id } })).map((b) => {
    const {
      id,
      documentHash,
      cardanoTxHash,
      midnightProofHash,
      midnightTxHash,
      zkVerified,
      supplierName,
    } = b;
    const info = {
      id,
      documentHash,
      cardanoTxHash,
      midnightProofHash,
      midnightTxHash,
      zkVerified,
      supplierName,
    };
    if (locked)
      return {
        ...info,
        quotedAmountLKR: "SEALED_UNTIL_DEADLINE",
        encryptedPayload: "SEALED_UNTIL_DEADLINE",
      };
    const { amount, pdf } = open(b);
    return {
      ...info,
      quotedAmountLKR: amount,
      pdf: pdf.toString("base64"),
      valid: hash(pdf) === documentHash,
    };
  });
});
export const POST = route(async (r) => {
  const b = await r.json();
  if (b.attach) {
    check(demo && b.tx, "A confirmed Preprod transaction is required");
    const existing = await db.auditEvent.findUniqueOrThrow({
      where: { id: str(b.attach), event: "BID_SEALED", AND: [{txHash: null}] },
    });
    const { rfqId, docHash, midnightProof } = existing;
    await record("BID_SEALED", rfqId, docHash, str(b.tx), midnightProof);
    return db.$transaction(async (t) => {
      const bid = await t.bid.findUniqueOrThrow({
        where: {
          rfqId_documentHash: { rfqId, documentHash: docHash },
          cardanoTxHash: null,
        },
        include: { rfq: true },
      });
      check(
        bid.rfq.cardanoCreateTxHash &&
          bid.rfq.status === "OPEN" &&
          bid.rfq.deadline > new Date(),
        "An open Preprod RFQ is required",
      );
      check(
        hash(open(bid).pdf) === docHash &&
          bid.midnightProofHash === midnightProof,
        "Stored quotation mismatch",
      );
      await t.auditEvent.update({
        where: { id: existing.id, AND: [{txHash: null}] },
        data: { txHash: b.tx },
      });
      return t.bid.update({
        where: { id: bid.id, cardanoTxHash: null },
        data: { cardanoTxHash: b.tx, supplierWallet: str(b.wallet) },
        select: { id: true },
      });
    });
  }
  const rfqId = str(b.rfqId),
    supplierName = str(b.supplierName),
    supplierWallet = str(b.wallet || "Demo");
  const box = {
    iv: str(b.iv, 32),
    wrappedKey: str(b.wrappedKey, 600),
    encryptedPayload: str(b.encryptedPayload, 5500000),
  };
  const documentHash = hash(open(box).pdf);
  check(documentHash === b.documentHash, "Document hash mismatch");
  const proof = await db.supplierCredential.findUniqueOrThrow({
    where: { id: str(b.proofId), rfqId },
  });
  check(proof.verified || demo, "Proof required");
  const event = await record(
    "BID_SEALED",
    rfqId,
    documentHash,
    b.tx,
    proof.commitment,
  );
  return db.$transaction(async (t) => {
    await t.supplierCredential.delete({
      where: { id: proof.id, expiresAt: { gt: new Date() } },
    });
    const rfq = await t.rFQ.findUniqueOrThrow({ where: { id: rfqId } });
    check(
      !rfq.cardanoCreateTxHash || event.txHash,
      "Preprod bids require a wallet signature",
    );
    check(
      rfq.status === "OPEN" && rfq.deadline > new Date(),
      "Bidding has closed",
    );
    await t.auditEvent.create({ data: event });
    return t.bid.create({
      data: {
        ...box,
        rfqId,
        supplierName,
        supplierWallet,
        documentHash,
        midnightProofHash: proof.commitment,
        midnightTxHash: proof.midnightTxHash,
        zkVerified: proof.verified,
        cardanoTxHash: event.txHash,
      },
      select: { id: true },
    });
  });
});


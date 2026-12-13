import { route, requestById, check, str } from "@/lib/api";
import { prove } from "@/lib/midnight";
import { db } from "@/lib/prisma";
export const POST = route(async (r) => {
  const { rfqId, score, active, tax } = await r.json(),
    rfq = await requestById(rfqId);
  check(rfq.deadline > new Date(), "Bidding has closed");
  const proof = await prove(
    rfq.id,
    rfq.minComplianceScore,
    score,
    active,
    str(tax),
  );
  const receipt = await db.supplierCredential.create({
    data: {
      rfqId,
      verified: proof.verified,
      commitment: proof.commitment,
      midnightTxHash: proof.midnightTxHash,
      expiresAt: new Date(Date.now() + 900000),
    },
  });
  return {
    ...receipt,
    verification: !receipt.verified
      ? "demo"
      : receipt.midnightTxHash
        ? "on-chain"
        : "local",
  };
});

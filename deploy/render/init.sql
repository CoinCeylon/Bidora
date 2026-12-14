BEGIN;
CREATE SCHEMA "bidora";
REVOKE ALL ON SCHEMA "bidora" FROM PUBLIC, anon, authenticated;
SET LOCAL search_path TO "bidora";

CREATE TABLE "RFQ" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "budgetRange" TEXT NOT NULL,
    "minComplianceScore" INTEGER NOT NULL DEFAULT 80,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "awardedBidId" TEXT,
    "cardanoCreateTxHash" TEXT,
    "cardanoAwardTxHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Bid" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rfqId" TEXT NOT NULL REFERENCES "RFQ"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "supplierName" TEXT NOT NULL,
    "supplierWallet" TEXT NOT NULL,
    "quotedAmountLKR" INTEGER,
    "encryptedPayload" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "wrappedKey" TEXT NOT NULL,
    "documentHash" TEXT NOT NULL,
    "cardanoTxHash" TEXT,
    "midnightProofHash" TEXT,
    "midnightTxHash" TEXT,
    "zkVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Bid_rfqId_documentHash_key" ON "Bid"("rfqId", "documentHash");

CREATE TABLE "SupplierCredential" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rfqId" TEXT NOT NULL,
    "commitment" TEXT NOT NULL,
    "midnightTxHash" TEXT,
    "verified" BOOLEAN NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "SupplierCredential_midnightTxHash_key" ON "SupplierCredential"("midnightTxHash");

CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "event" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "docHash" TEXT NOT NULL,
    "midnightProof" TEXT NOT NULL,
    "txHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "AuditEvent_txHash_key" ON "AuditEvent"("txHash");

CREATE TABLE "HostedWalletCheckpoint" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "encrypted" BYTEA NOT NULL
);
ALTER TABLE "bidora"."RFQ" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bidora"."Bid" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bidora"."SupplierCredential" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bidora"."AuditEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bidora"."HostedWalletCheckpoint" ENABLE ROW LEVEL SECURITY;
COMMIT;

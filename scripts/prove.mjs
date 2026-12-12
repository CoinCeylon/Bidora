import { CompiledContract } from "@midnight-ntwrk/compact-js";
import { httpClientProofProvider } from "@midnight-ntwrk/midnight-js-http-client-proof-provider";
import { NodeZkConfigProvider } from "@midnight-ntwrk/midnight-js-node-zk-config-provider";
import { submitCallTx } from "@midnight-ntwrk/midnight-js-contracts";
import { Contract } from "../contracts/managed/bidora/contract/index.js";
import { getProviders } from "../midnight-providers.mjs";
import { resolve } from "node:path";
import { text } from "node:stream/consumers";
const { url, taxHash, rfq, min, score, active } = JSON.parse(
  await text(process.stdin),
);
const witness =
  (value) =>
  ({ privateState }) => [privateState, value];
const assets = resolve("contracts/managed/bidora");
const compiledContract = CompiledContract.make("bidora", Contract).pipe(
  CompiledContract.withWitnesses({
    privateSupplierTaxId: witness(Uint8Array.from(Buffer.from(taxHash, "hex"))),
    privateComplianceScore: witness(BigInt(score)),
    privateIsActiveRegistration: witness(active),
  }),
  CompiledContract.withCompiledFileAssets(assets),
);
const zkConfigProvider = new NodeZkConfigProvider(assets);
const providers = {
  ...(await getProviders()),
  zkConfigProvider,
  proofProvider: httpClientProofProvider({ url, zkConfigProvider }),
};
const result = await submitCallTx(providers, {
  compiledContract,
  contractAddress: process.env.MIDNIGHT_CONTRACT_ADDRESS,
  circuitId: "verifySupplierEligibility",
  args: [BigInt(min), Uint8Array.from(Buffer.from(rfq, "hex"))],
});
console.log("BIDORA:" + Buffer.from(result.private.result).toString("hex"));

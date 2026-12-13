import * as runtime from "@midnight-ntwrk/compact-runtime";
import * as ledger from "@midnightntwrk/ledger-v9";
import {
  Contract,
  ledger as decodeLedger,
} from "../contracts/managed/bidora/contract/index.js";
import { httpClientProvingProvider } from "@midnight-ntwrk/midnight-js-http-client-proof-provider";
import { NodeZkConfigProvider } from "@midnight-ntwrk/midnight-js-node-zk-config-provider";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { verifyTransaction } from "./verify-midnight.mjs";

export async function localProof(
  { url, taxHash, rfq, min, score, active },
  corrupt = false,
  verify = verifyTransaction,
) {
  const constantWitness = (value) => () => [undefined, value];
  const contract = new Contract({
    privateSupplierTaxId: constantWitness(
      Uint8Array.from(Buffer.from(taxHash, "hex")),
    ),
    privateComplianceScore: constantWitness(BigInt(score)),
    privateIsActiveRegistration: constantWitness(active),
  });
  const key = "00".repeat(32),
    init = await contract.initialState(
      runtime.createConstructorContext(undefined, key),
    );
  const id = "verifySupplierEligibility";
  const config = new NodeZkConfigProvider(resolve("contracts/managed/bidora"));
  const sdk = httpClientProvingProvider(url, config);
  const keys = await sdk.lookupKey(id);
  let proof;
  const provider = {
    ...sdk,
    async prove(...args) {
      const bytes = await sdk.prove(...args);
      if (corrupt) bytes.fill(0, 35);
      proof = bytes;
      return bytes;
    },
  };
  // One isolated ledger per proof. No public deployment or funded account is involved.
  const state = ledger.ContractState.deserialize(
    init.currentContractState.serialize(),
  );
  const op = new ledger.ContractOperation();
  op.verifierKey = keys.verifierKey;
  state.setOperation(id, op);
  const deploy = new ledger.ContractDeploy(state);
  const net = "undeployed",
    now = new Date(),
    ttl = new Date(+now + 1800000),
    seconds = BigInt(Math.floor(+now / 1000));
  const initialLedger = ledger.LedgerState.blank(net);
  const strict = new ledger.WellFormedStrictness();
  strict.enforceBalancing = false;
  strict.verifyContractProofs = true;
  const bc = {
    secondsSinceEpoch: seconds,
    secondsSinceEpochErr: 1,
    parentBlockHash: key,
    lastBlockTime: seconds - 1n,
  };
  async function apply(tx, ls) {
    const proven = (
      await tx.prove(provider, ledger.CostModel.initialCostModel())
    ).bind();

    if (proof)
      await verify(ls.serialize(), proven.serialize(), seconds);
    const verified = proven.wellFormed(ls, strict, now);
    const [next, res] = ls.apply(
      verified,
      new ledger.TransactionContext(ls, bc),
    );
    if (res.type !== "success") throw Error("Local ledger rejected circuit");
    return next;
  }
  const initialized = await apply(
    ledger.Transaction.fromParts(
      net,
      undefined,
      undefined,
      ledger.Intent.new(ttl).addDeploy(deploy),
    ),
    initialLedger,
  );
  const ctx = runtime.createCircuitContext({
    circuitId: id,
    contractAddress: deploy.address,
    coinPublicKeyOrZswapState: key,
    contractState: init.currentContractState,
    privateState: undefined,
  });
  const out = await contract.circuits.verifySupplierEligibility(
    ctx,
    BigInt(min),
    Uint8Array.from(Buffer.from(rfq, "hex")),
  );
  const t = out.context.callProofDataTrace[0],
    rand = ledger.communicationCommitmentRandomness();
  const query = new ledger.QueryContext(
    initialized.index(deploy.address).data,
    deploy.address,
  );
  const transcript = new ledger.PreTranscript(
    query,
    t.publicTranscript,
    ledger.communicationCommitment(t.input, t.output, rand),
  );
  const call = new ledger.PrePartitionContractCall(
    deploy.address,
    id,
    op,
    transcript,
    t.privateTranscriptOutputs,
    t.input,
    t.output,
    rand,
    id,
  );
  const finalState = await apply(
    ledger.Transaction.fromParts(net).addCalls(
      { tag: "first" },
      [call],
      initialized.parameters,
      ttl,
    ),
    initialized,
  );

  const stateData = runtime.ContractState.deserialize(
    finalState.index(deploy.address).serialize(),
  );
  const result = decodeLedger(stateData.data);
  if (
    !proof?.length ||
    result.verifiedSupplierCount !== 1n ||
    !Buffer.from(result.lastVerifiedCommitment).equals(out.result)
  )
    throw Error("Invalid proof result");
  return createHash("sha256").update(proof).digest("hex");
}

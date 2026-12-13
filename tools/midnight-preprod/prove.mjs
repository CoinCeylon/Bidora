import { resolve } from "node:path";
import { text } from "node:stream/consumers";
import { firstValueFrom, filter, timeout } from "rxjs";
import { submitCallTx } from "@midnightntwrk/midnight-js-contracts";
import { httpClientProofProvider } from "@midnightntwrk/midnight-js-http-client-proof-provider";
import { indexerPublicDataProvider } from "@midnightntwrk/midnight-js-indexer-public-data-provider";
import { NodeZkConfigProvider } from "@midnightntwrk/midnight-js-node-zk-config-provider";
import { Transaction } from "@midnightntwrk/midnight-js-protocol/v9";
import { CompiledContract } from "@midnightntwrk/midnight-js-protocol/v9/compact-js";
import {
  createLedger9MidnightProvider,
  createLedger9WalletProvider,
} from "@midnightntwrk/midnight-js-types";
import {
  operatorKeys,
  networkId,
  preprodEndpoints,
  withOperatorWallet,
} from "./operator-wallet.mjs";

try {
  const { url, taxHash, rfq, min, score, active } = JSON.parse(
    await text(process.stdin),
  );
  const contractAddress = process.env.MIDNIGHT_CONTRACT_ADDRESS?.trim() ?? "";
  if (!/^[a-f0-9]{64}$/i.test(contractAddress))
    throw new Error("Configure a valid Midnight Preprod contract address.");
  const keys = operatorKeys();
  const { indexerHttpUrl, indexerWsUrl } = preprodEndpoints();
  const assets = resolve("contracts/managed/bidora");
  const { Contract } = await import("./generated/index.js");
  const witness =
    (value) =>
    ({ privateState }) => [privateState, value];
  const compiledContract = CompiledContract.make("bidora", Contract).pipe(
    CompiledContract.withWitnesses({
      privateSupplierTaxId: witness(
        Uint8Array.from(Buffer.from(taxHash, "hex")),
      ),
      privateComplianceScore: witness(BigInt(score)),
      privateIsActiveRegistration: witness(active),
    }),
    CompiledContract.withCompiledFileAssets(assets),
  );
  const zkConfigProvider = new NodeZkConfigProvider(assets);
  const { commitment, txHash } = await withOperatorWallet(
    keys,
    url,
    async (wallet) => {
      const state = await firstValueFrom(
        wallet.state().pipe(
          filter((s) => s.isSynced),
          timeout(90_000),
        ),
      ).catch(() => {
        throw new Error(
          "Midnight operator wallet has not synced. Run the wallet sync command before retrying.",
        );
      });
      if (state.dust.balance(new Date()) <= 0n)
        throw new Error("Midnight operator wallet needs spendable tDUST.");
      const { coinPublicKey, encryptionPublicKey } = state.shielded;
      const providers = {
        config: { networkId, ttlSeconds: 300 },
        zkConfigProvider,
        publicDataProvider: indexerPublicDataProvider(
          indexerHttpUrl,
          indexerWsUrl,
        ),
        proofProvider: httpClientProofProvider(url, zkConfigProvider),
        walletProvider: createLedger9WalletProvider({
          getCoinPublicKey: () => coinPublicKey.toHexString(),
          getEncryptionPublicKey: () => encryptionPublicKey.toHexString(),
          balanceTx: async (tx, ttl) => {
            const unbound = wallet.adoptTransaction(tx.serialize(), "Unbound");
            const recipe = await wallet.balanceUnboundTransaction(unbound, {
              ttl,
            });
            return wallet.finalizeRecipe(recipe);
          },
        }),
        midnightProvider: createLedger9MidnightProvider(async (tx) => {
          const identifier = tx
            .deserialize({ v9: Transaction })
            .identifiers()[0];
          console.log("BIDORA_SUBMITTED:" + identifier);
          await wallet.submitTransaction(
            wallet.adoptTransaction(tx.serialize(), "Finalized"),
          );
          return identifier;
        }),
      };
      const result = await submitCallTx(providers, {
        compiledContract,
        contractAddress,
        circuitId: "verifySupplierEligibility",
        args: [BigInt(min), Uint8Array.from(Buffer.from(rfq, "hex"))],
      });
      return {
        commitment: Buffer.from(result.private.result).toString("hex"),
        txHash: result.public.txHash,
      };
    },
  );
  console.log(`BIDORA:${commitment} ${txHash}`);
} catch (error) {
  // Provider errors can contain indexer credentials or serialized transactions.
  const detail = String(error.message);
  const safePrefixes = [
    "Configure ",
    "Midnight operator wallet ",
    "The Midnight checkpoint ",
  ];
  console.log(
    "BIDORA_ERROR:" +
      (safePrefixes.some((prefix) => detail.startsWith(prefix))
        ? detail
        : "Midnight Preprod verification failed. Check the operator wallet, available tDUST and proof server."),
  );
  process.exitCode = 1;
}

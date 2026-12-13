import "./styles.css";
import { Buffer } from "buffer";
import {
  deployContract,
  findDeployedContract,
} from "@midnightntwrk/midnight-js-contracts";
import { dappConnectorProofProvider } from "@midnightntwrk/midnight-js-dapp-connector-proof-provider";
import { FetchZkConfigProvider } from "@midnightntwrk/midnight-js-fetch-zk-config-provider";
import { indexerPublicDataProvider } from "@midnightntwrk/midnight-js-indexer-public-data-provider";
import { levelPrivateStateProvider } from "@midnightntwrk/midnight-js-level-private-state-provider";
import { CostModel, Transaction } from "@midnightntwrk/midnight-js-protocol/v9";
import { CompiledContract } from "@midnightntwrk/midnight-js-protocol/v9/compact-js";
import {
  createLedger9MidnightProvider,
  createLedger9WalletProvider,
} from "@midnightntwrk/midnight-js-types";
import {
  deserializeLedger9CompactContractState,
  fromHex,
  toHex,
  validatePassword,
} from "@midnightntwrk/midnight-js-utils";
import { Contract, ledger } from "./generated/index.js";

globalThis.Buffer = Buffer;
const network = "preprod";
const privateStateId = "bidoraPreprodTest";
const element = (id) => document.getElementById(id);
const status = (message) => {
  element("status").textContent = message;
};
const sampleState = () => ({
  taxBytes: Array.from(crypto.getRandomValues(new Uint8Array(32))),
  score: 95,
  active: true,
});
const compiledContract = CompiledContract.make("bidora", Contract).pipe(
  CompiledContract.withWitnesses({
    privateSupplierTaxId: ({ privateState }) => [
      privateState,
      Uint8Array.from(privateState.taxBytes),
    ],
    privateComplianceScore: ({ privateState }) => [
      privateState,
      BigInt(privateState.score),
    ],
    privateIsActiveRegistration: ({ privateState }) => [
      privateState,
      privateState.active,
    ],
  }),
  CompiledContract.withCompiledFileAssets("/artifacts"),
);

let connection;
let account;
let busy = false;
const pendingTransactions = new Set();

function updateButtons() {
  element("connect").disabled = busy;
  element("deploy").disabled =
    busy ||
    !connection ||
    pendingTransactions.has("deploy") ||
    Boolean(element("contract").value.trim());
  const addressReady = /^[a-f0-9]{64}$/i.test(element("contract").value.trim());
  element("read").disabled = busy || !addressReady;
  element("verify").disabled =
    busy || !connection || !addressReady || pendingTransactions.has("verify");
}
element("contract").addEventListener("input", updateButtons);
element("contract").value =
  localStorage.getItem("bidora-midnight-contract") ?? "";
status("Ready to connect");
updateButtons();

function indexer() {
  const key = element("indexer").value.trim();
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(key))
    throw new Error("Enter a Midnight Preprod Blockfrost project ID.");
  const query = "?project_id=" + encodeURIComponent(key);
  return indexerPublicDataProvider(
    "https://midnight-preprod.blockfrost.io/api/v0" + query,
    "wss://midnight-preprod.blockfrost.io/api/v0/ws" + query,
  );
}

async function networkProviders(action) {
  const api = connection;
  const state = await api.getConnectionStatus();
  if (state.status !== "connected" || state.networkId !== network)
    throw new Error("Connect Lace on Midnight Preprod.");
  const publicDataProvider = indexer();
  const password = element("password").value;
  validatePassword(password);
  const { balance } = await api.getDustBalance();
  if (balance === 0n)
    throw new Error(
      "This wallet has no spendable DUST. Fund it and register its tNIGHT in Lace.",
    );
  const shielded = await api.getShieldedAddresses();
  const zkConfigProvider = new FetchZkConfigProvider(
    location.origin + "/artifacts",
    { fetchFunc: fetch.bind(window) },
  );
  return {
    privateStateProvider: levelPrivateStateProvider({
      privateStoragePasswordProvider: () => password,
      accountId: account,
    }),
    publicDataProvider,
    zkConfigProvider,
    proofProvider: await dappConnectorProofProvider(
      api,
      zkConfigProvider,
      CostModel.initialCostModel(),
    ),
    walletProvider: createLedger9WalletProvider({
      getCoinPublicKey: () => shielded.shieldedCoinPublicKey,
      getEncryptionPublicKey: () => shielded.shieldedEncryptionPublicKey,
      balanceTx: async (transaction) =>
        fromHex(
          (await api.balanceUnsealedTransaction(toHex(transaction.serialize())))
            .tx,
        ),
    }),
    midnightProvider: createLedger9MidnightProvider(async (transaction) => {
      const hash = transaction
        .deserialize({ v9: Transaction })
        .identifiers()[0];
      await api.submitTransaction(toHex(transaction.serialize()));
      pendingTransactions.add(action);
      status(
        "Submitted " +
          hash +
          ". Keep this page open while the indexer checks finality.",
      );
      return hash;
    }),
    config: { networkId: network, ttlSeconds: 1800 },
  };
}

function run(id, work) {
  element(id).addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    updateButtons();
    try {
      await work();
    } catch (error) {
      const hasSubmitted = pendingTransactions.has(id);
      const detail =
        error?.cause?.message ??
        error?.cause?.reason ??
        error?.message ??
        error?.reason ??
        String(error);
      const key = element("indexer").value.trim();
      const message = key
        ? String(detail).replaceAll(key, "[redacted]")
        : String(detail);
      if (hasSubmitted) {
        status(
          element("status").textContent +
            "\nFinality check failed. Check the submitted transaction before retrying. " +
            message,
        );
      } else {
        status(message);
      }
    } finally {
      busy = false;
      updateButtons();
    }
  });
}

run("connect", async () => {
  connection = undefined;
  account = undefined;
  element("address").textContent = "";
  element("dust").textContent = "";
  const lace = Object.values(window.midnight ?? {}).filter(
    (wallet) =>
      wallet?.rdns === "io.lace.wallet" &&
      wallet.apiVersion?.startsWith("4.") &&
      typeof wallet.connect === "function",
  );
  if (lace.length !== 1)
    throw new Error(
      "Enable one Lace extension that supports Midnight, then select Midnight Preprod.",
    );
  status("Approve the connection in Lace.");
  const api = await lace[0].connect(network);
  const state = await api.getConnectionStatus();
  if (state.status !== "connected" || state.networkId !== network)
    throw new Error("Switch Lace to Midnight Preprod.");
  const { unshieldedAddress } = await api.getUnshieldedAddress();
  if (!unshieldedAddress.startsWith("mn_addr_preprod1"))
    throw new Error("Lace did not return a Midnight Preprod address.");
  connection = api;
  account = unshieldedAddress;
  element("address").textContent = account;
  status(
    "Connected to Midnight Preprod. Fund the wallet with spendable test DUST before deploying.",
  );
  if (typeof api.getDustBalance === "function") {
    try {
      const balance = await api.getDustBalance();
      element("dust").textContent =
        "Wallet DUST balance (base units) " +
        String(balance.balance ?? balance);
    } catch {
      element("dust").textContent = "Check the spendable DUST balance in Lace.";
    }
  }
});

run("deploy", async () => {
  status("Building the deployment. Review the request in Lace.");
  const providers = await networkProviders("deploy");
  const result = await deployContract(providers, {
    compiledContract,
    privateStateId,
    initialPrivateState: sampleState(),
  });
  const info = result.deployTxData.public;
  element("contract").value = info.contractAddress;
  localStorage.setItem("bidora-midnight-contract", info.contractAddress);
  pendingTransactions.delete("deploy");
  status(
    "Deployment confirmed\nContract: " +
      info.contractAddress +
      "\nTransaction: " +
      info.txId,
  );
});

run("verify", async () => {
  status("Preparing the sample eligibility proof. Review the request in Lace.");
  const providers = await networkProviders("verify");
  const contract = await findDeployedContract(providers, {
    compiledContract,
    contractAddress: element("contract").value.trim(),
    privateStateId,
    initialPrivateState: sampleState(),
  });
  const commitment = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("Bidora Midnight Preprod sample"),
  );
  const result = await contract.callTx.verifySupplierEligibility(
    80n,
    new Uint8Array(commitment),
  );
  pendingTransactions.delete("verify");
  status(
    "Eligibility call confirmed\nTransaction: " +
      result.public.txId +
      "\nBlock: " +
      result.public.blockHeight,
  );
});

run("read", async () => {
  const state = await indexer().queryContractState(
    element("contract").value.trim(),
  );
  if (!state)
    throw new Error(
      "Contract state unavailable. Check the address and Preprod finality.",
    );
  const decoded = state.contractState.deserialize({
    v9: {
      deserialize: (bytes) =>
        deserializeLedger9CompactContractState(bytes, {
          caller: "Bidora Preprod: read public state",
        }),
    },
  });
  const result = ledger(decoded.data);
  status(
    "Verified supplier count: " +
      result.verifiedSupplierCount +
      "\nLatest commitment: " +
      toHex(result.lastVerifiedCommitment),
  );
});

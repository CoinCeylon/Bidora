import type { BrowserWallet } from "@meshsdk/core";
import { api } from "./client";
export type Metadata = {
  event: "RFQ_CREATED" | "BID_SEALED" | "TENDER_AWARDED";
  rfqId: string;
  docHash: string;
  midnightProof: string;
};
export const explorer = (tx: string) => "https://preprod.cexplorer.io/tx/" + tx;
export async function inspectWallet(wallet: BrowserWallet) {
  if ((await wallet.getNetworkId()) !== 0)
    throw Error("Select Cardano Preprod in your wallet.");
  const address = await wallet.getChangeAddress();
  if (!address.startsWith("addr_test1"))
    throw Error("A testnet address is required.");
  const utxos = (await wallet.getUtxos()) ?? [];
  const funds = (u: (typeof utxos)[number]) =>
    Number(u.output.amount.find((a) => a.unit === "lovelace")?.quantity || 0);
  const candidates = utxos
    .filter((u) => u.output.amount.length === 1)
    .sort((a, b) => funds(b) - funds(a))
    .slice(0, 20);
  if (!candidates.length)
    throw Error(
      "No ADA-only funds found. Request test ADA from the Pre-production faucet and refresh.",
    );
  const refs = candidates.map(
    (u) => u.input.txHash + "#" + u.input.outputIndex,
  );
  const { available, params, provider } = await api("preprod", { refs });
  const inputs = candidates.filter((_, i) => available.includes(refs[i]));
  const amount = inputs.reduce((sum, u) => sum + funds(u), 0) / 1e6;
  if (amount < 2)
    throw Error(
      "Request at least 2 tADA from the Pre-production faucet for fees and change.",
    );
  return { inputs, params, address, amount, provider };
}
export async function commitHashToCardano(
  wallet: BrowserWallet,
  data: Metadata,
) {
  const { MeshTxBuilder } = await import("@meshsdk/core");
  const { inputs, params, address } = await inspectWallet(wallet);
  const tx = await new MeshTxBuilder({ params })
    .setNetwork("preprod")
    .changeAddress(address)
    .selectUtxosFrom(inputs)
    .metadataValue(2026, {
      app: "Bidora-UniHack2026",
      ...data,
      timestamp: new Date().toISOString(),
    })
    .complete();
  if (
    (await wallet.getNetworkId()) !== 0 ||
    (await wallet.getChangeAddress()) !== address
  )
    throw Error("Wallet changed. Reconnect before signing.");
  const signed = await wallet.signTx(tx);
  return wallet.submitTx(signed);
}

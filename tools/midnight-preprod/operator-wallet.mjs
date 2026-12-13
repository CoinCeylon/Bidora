import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  createKeystore,
  DustWallet,
  NoOpTransactionHistoryStorage,
  PublicKey,
  ShieldedWallet,
  UnshieldedWallet,
  WalletFacade,
  WalletSeeds,
} from "@midnightntwrk/wallet-sdk";
import {
  CustomForkingDustWallet,
  dustVariantConfigurations,
  dustWalletProbes,
} from "@midnightntwrk/wallet-sdk/dust";
import { V1Builder } from "@midnightntwrk/wallet-sdk/dust/v1";
import { V2Builder, SyncService } from "@midnightntwrk/wallet-sdk/dust/v2";

export const networkId = "preprod";

function projectedDustWallet(configuration) {
  const { v1, v2, migration } = dustVariantConfigurations(configuration);
  return CustomForkingDustWallet(
    {
      ...configuration,
      ...dustWalletProbes(configuration),
      chainVersionProbe: async () => {
        const response = await fetch(
          configuration.indexerClientConnection.indexerHttpUrl,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query: "{ block { protocolVersion } }" }),
            signal: AbortSignal.timeout(4500),
          },
        );
        const { data } = await response.json();
        return BigInt(data.block.protocolVersion);
      },
    },
    { builder: new V1Builder().withDefaults(), configuration: v1 },
    {
      builder: new V2Builder()
        .withDefaults()
        .withMigration(migration)
        .withSync(
          SyncService.makeEventLessSyncService,
          SyncService.makeEventLessSyncCapability,
        )
        .withStartAuxDefaults(),
      configuration: v2,
    },
  );
}

export function operatorKeys() {
  const seed = process.env.MIDNIGHT_OPERATOR_SEED?.trim() ?? "";
  delete process.env.MIDNIGHT_OPERATOR_SEED;
  if (!/^[a-f0-9]{64}$/i.test(seed))
    throw new Error("Configure the dedicated Midnight operator wallet seed.");
  const seeds = WalletSeeds.fromMasterSeed(Buffer.from(seed, "hex"));
  const keystore = createKeystore(
    { kind: "schnorr", secret: seeds.unshielded },
    networkId,
  );
  return { seeds, keystore, address: keystore.getBech32Address().asString() };
}

export function preprodEndpoints() {
  const key = process.env.MIDNIGHT_PREPROD_PROJECT_ID?.trim() ?? "";
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(key))
    throw new Error("Configure a Midnight Preprod Blockfrost project ID.");
  const endpoint = (value) => {
    const url = new URL(value);
    url.searchParams.set("project_id", key);
    return url;
  };
  return {
    indexerHttpUrl: endpoint("https://midnight-preprod.blockfrost.io/api/v0")
      .href,
    indexerWsUrl: endpoint("wss://midnight-preprod.blockfrost.io/api/v0/ws")
      .href,
    relayURL: endpoint("wss://rpc.midnight-preprod.blockfrost.io"),
  };
}

export async function withOperatorWallet(
  keys,
  proofServer,
  work,
  checkpointInterval = 0,
) {
  const { address, seeds, keystore } = keys;
  const file = resolve(
    process.env.MIDNIGHT_OPERATOR_CHECKPOINT ||
      `tmp/midnight-preprod-wallet/sync-${address}.json`,
  );
  await mkdir(dirname(file), { recursive: true });
  const lockPath = file + ".lock";
  const lock = await open(lockPath, "wx", 0o600).catch((error) => {
    if (error.code === "EEXIST")
      throw new Error(
        "Midnight operator wallet is busy. Try again when the current operation finishes.",
      );
    throw error;
  });
  let wallet;
  let saving;
  let timer;
  const save = async () => {
    saving ??= (async () => {
      const [shielded, unshielded, dust] = await Promise.all([
        wallet.shielded.serializeState(),
        wallet.unshielded.serializeState(),
        wallet.dust.serializeState(),
      ]);
      await writeFile(
        file + ".tmp",
        JSON.stringify({ address, shielded, unshielded, dust }),
        { mode: 0o600 },
      );
      await rename(file + ".tmp", file);
    })().finally(() => {
      saving = undefined;
    });
    return saving;
  };
  try {
    const saved = await readFile(file, "utf8")
      .then(JSON.parse)
      .catch((error) => {
        if (error.code !== "ENOENT") throw error;
        return undefined;
      });
    if (saved?.address && saved.address !== address)
      throw new Error(
        "The Midnight checkpoint belongs to a different operator wallet.",
      );
    const { relayURL, ...indexerClientConnection } = preprodEndpoints();
    wallet = await WalletFacade.init({
      configuration: {
        networkId,
        indexerClientConnection,
        relayURL,
        provingServerUrl: new URL(proofServer),
        txHistoryStorage: new NoOpTransactionHistoryStorage(),
        costParameters: {
          additionalFeeOverhead: 300_000_000_000_000n,
          feeBlocksMargin: 5,
        },
      },
      shielded: (config) =>
        saved
          ? ShieldedWallet(config).restore(saved.shielded)
          : ShieldedWallet(config).startWithSeed(seeds.shielded),
      unshielded: (config) =>
        saved
          ? UnshieldedWallet(config).restore(saved.unshielded)
          : UnshieldedWallet(config).startWithPublicKey(
              PublicKey.fromKeyStore(keystore),
            ),
      dust: (config) => {
        if (!saved?.dust)
          return projectedDustWallet(config).startWithSeed(seeds.dust);
        const { protocolVersion } = JSON.parse(saved.dust);
        const Wallet =
          BigInt(protocolVersion) < 2_000_000n
            ? DustWallet(config)
            : projectedDustWallet(config);
        return Wallet.restore(saved.dust);
      },
    });
    await wallet.start(seeds);
    if (checkpointInterval)
      timer = setInterval(
        () =>
          save().catch(() =>
            console.error("Wallet checkpoint could not be saved."),
          ),
        checkpointInterval,
      );
    try {
      return await work(wallet);
    } finally {
      clearInterval(timer);
      await save().catch(() =>
        console.error("Wallet checkpoint could not be saved."),
      );
    }
  } finally {
    try {
      await wallet?.stop();
    } finally {
      await lock.close();
      await rm(lockPath);
    }
  }
}

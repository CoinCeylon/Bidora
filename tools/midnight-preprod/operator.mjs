import { filter, firstValueFrom, throttleTime } from "rxjs";
import { operatorKeys, withOperatorWallet } from "./operator-wallet.mjs";

const projectId = process.env.MIDNIGHT_PREPROD_PROJECT_ID?.trim();
if (projectId) {
  // Wallet dependencies can include credential-bearing endpoint URLs in diagnostics.
  for (const level of ["log", "warn", "error"]) {
    const original = console[level].bind(console);
    console[level] = (...args) =>
      original(
        ...args.map((arg) =>
          typeof arg === "string"
            ? arg.replaceAll(projectId, "[redacted]")
            : arg,
        ),
      );
  }
}
const action = process.argv[2] ?? "address";
try {
  if (!["address", "sync", "register"].includes(action))
    throw new Error("Use address, sync or register.");
  const keys = operatorKeys();
  console.log("Midnight Preprod receive address", keys.address);
  if (action !== "address") {
    await withOperatorWallet(
      keys,
      process.env.MIDNIGHT_PROOF_SERVER_URL || "http://127.0.0.1:6300",
      async (wallet) => {
        const tracking = wallet
          .state()
          .pipe(throttleTime(30_000))
          .subscribe({
            next: ({ dust }) =>
              console.log(
                "DUST sync",
                String(dust.progress.appliedIndex),
                "/",
                String(dust.progress.highestRelevantWalletIndex),
              ),
            error: () => {},
          });
        try {
          const state = await wallet.waitForSyncedState();
          console.log(
            "Wallet synced. Spendable DUST in base units",
            String(state.dust.balance(new Date())),
          );
          if (action === "sync") return;
          const coins = state.unshielded.availableCoins;
          if (!coins.length)
            throw new Error("Fund the operator address with tNIGHT first.");
          const unregistered = coins.filter(
            (coin) => !coin.meta?.registeredForDustGeneration,
          );
          if (!unregistered.length) {
            console.log("The wallet’s tNIGHT is already registered.");
            return;
          }
          const { fee } = await wallet.estimateRegistration(unregistered);
          await wallet.waitForGeneratedDust(unregistered, fee);
          const recipe = await wallet.registerNightUtxosForDustGeneration(
            unregistered,
            keys.keystore.getPublicKey(),
            (payload) => keys.keystore.signDataAsync(payload),
          );
          const transaction = await wallet.finalizeRecipe(recipe);
          console.log(
            "Registration submitted",
            String(await wallet.submitTransaction(transaction)),
          );
          await firstValueFrom(
            wallet
              .state()
              .pipe(
                filter(
                  (s) =>
                    s.isSynced &&
                    s.unshielded.availableCoins.length > 0 &&
                    s.unshielded.availableCoins.every(
                      (coin) => coin.meta?.registeredForDustGeneration,
                    ) &&
                    s.dust.balance(new Date()) > 0n,
                ),
              ),
          );
          console.log("Registration indexed. Spendable DUST is available.");
        } finally {
          tracking.unsubscribe();
        }
      },
      60_000,
    );
  }
} catch (error) {
  const key = process.env.MIDNIGHT_PREPROD_PROJECT_ID?.trim();
  console.error(
    key
      ? String(error.message).replaceAll(key, "[redacted]")
      : String(error.message),
  );
  process.exitCode = 1;
}

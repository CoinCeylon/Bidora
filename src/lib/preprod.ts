import "server-only";
const key = process.env.BLOCKFROST_PROJECT_ID;
export const provider = key ? "Blockfrost" : "Koios";
const hex = /^[a-f0-9]{64}$/;
export async function query(path: string, body?: unknown) {
  const res = await fetch(
    (key
      ? "https://cardano-preprod.blockfrost.io/api/v0/"
      : "https://preprod.koios.rest/api/v1/") + path,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
      headers: key
        ? { project_id: key }
        : { "content-type": "application/json" },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    },
  );
  if (key && res.status === 404) return null;
  if (!res.ok)
    throw Error(
      provider +
        " Preprod lookup failed (" +
        res.status +
        "). Check provider settings or retry.",
    );
  return res.json();
}
export async function metadata(tx: string) {
  if (!hex.test(tx)) throw Error("Invalid transaction ID");
  if (key)
    return (await query("txs/" + tx + "/metadata"))?.find(
      (x: { label: string }) => x.label === "2026",
    )?.json_metadata;
  const rows = await query("tx_metadata", { _tx_hashes: [tx] });
  return rows.find((x: { tx_hash: string }) => x.tx_hash === tx)?.metadata?.[
    "2026"
  ];
}
export async function validateInputs(refs: string[]) {
  if (
    !Array.isArray(refs) ||
    !refs.length ||
    refs.length > 20 ||
    refs.some(
      (x) => typeof x !== "string" || !/^([a-f0-9]{64})#[0-9]{1,6}$/.test(x),
    )
  )
    throw Error("Invalid testnet inputs");
  const available: string[] = [];
  if (key) {
    const [tx, index] = refs[0].split("#");
    const data = await query("txs/" + tx + "/utxos");
    if (
      data?.outputs?.some(
        (o: { output_index: number }) => o.output_index === Number(index),
      )
    )
      available.push(refs[0]);
  } else {
    const rows = await query("utxo_info", { _utxo_refs: refs });
    for (const row of rows)
      if (row.is_spent === false)
        available.push(row.tx_hash + "#" + row.tx_index);
  }
  if (!available.length)
    throw Error(
      "No matching Preprod funds yet. Check Lace or Eternl is on Preprod, then refresh after funding.",
    );
  const p = key
    ? await query("epochs/latest/parameters")
    : (await query("epoch_params?order=epoch_no.desc&limit=1"))[0];
  const params = {
    minFeeA: Number(p.min_fee_a),
    minFeeB: Number(p.min_fee_b),
    maxTxSize: Number(p.max_tx_size),
    coinsPerUtxoSize: Number(p.coins_per_utxo_size),
  };
  if (!Object.values(params).every((n) => Number.isFinite(n) && n > 0))
    throw Error("Preprod fee parameters unavailable");
  return { provider, available, params };
}

export async function api(path: string, body?: unknown) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
export const bytes = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function base64(b: ArrayBuffer) {
  const u = new Uint8Array(b);
  let out = "";
  for (let i = 0; i < u.length; i += 8192)
    out += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(out);
}
export async function digest(v: ArrayBuffer | string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof v === "string" ? new TextEncoder().encode(v) : v,
      ),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function seal(file: File, amount: number, key: string) {
  if (!file.size || file.size > 3000000) throw Error("Choose a PDF up to 3 MB");
  const data = await file.arrayBuffer(),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt"],
  );
  const rsa = await crypto.subtle.importKey(
    "spki",
    bytes(key),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["wrapKey"],
  );
  const encryptedPayload = base64(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aes,
      new TextEncoder().encode(JSON.stringify({ amount, pdf: base64(data) })),
    ),
  );
  return {
    encryptedPayload,
    iv: base64(iv.buffer),
    wrappedKey: base64(
      await crypto.subtle.wrapKey("raw", aes, rsa, "RSA-OAEP"),
    ),
    documentHash: await digest(data),
  };
}

/**
 * UUID v4 that also works outside a secure context (crypto.randomUUID needs
 * HTTPS; getRandomValues does not).
 */
export function uuid(): string {
  if (typeof crypto.randomUUID === "function" && globalThis.isSecureContext) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const DEVICE_KEY = "plateform.deviceId";

/** Stable id of this browser. Becomes a signed device identity with device pairing. */
export function deviceId(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): string {
  let id = storage.getItem(DEVICE_KEY);
  if (!id) {
    id = uuid();
    storage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** Non-cryptographic 2×53-bit hash (cyrb53 with two seeds), used only to keep idempotency keys short. */
export function shortHash(text: string): string {
  const one = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
  };
  return one(1) + one(2);
}

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time string comparison to avoid timing side-channels.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Signs `<timestamp>.<rawBody>` using HMAC-SHA256 via Web Crypto API
 * (works natively inside Convex runtime without `"use node"`).
 */
export async function signWebhookPayload(
  secret: string,
  timestamp: string,
  rawBody: string
): Promise<string> {
  if (!secret) {
    throw new Error("WEBHOOK_SIGNING_SECRET is not configured");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${rawBody}`)
  );
  return `sha256=${toHex(signatureBuffer)}`;
}

/**
 * Verifies `X-LendLoop-Signature` and rejects stale timestamps.
 */
export async function verifyWebhookSignature(args: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  maxAgeSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { secret, timestamp, signature, rawBody, maxAgeSeconds = 300 } = args;

  if (!secret) {
    return { ok: false, reason: "WEBHOOK_SIGNING_SECRET is not configured" };
  }
  if (!timestamp || !signature) {
    return { ok: false, reason: "Missing signature or timestamp headers" };
  }

  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs)) {
    return { ok: false, reason: "Invalid timestamp header" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - parsedTs) > maxAgeSeconds) {
    return { ok: false, reason: "Timestamp outside allowed replay window" };
  }

  const expected = await signWebhookPayload(secret, timestamp, rawBody);
  if (!timingSafeEqual(expected, signature)) {
    return { ok: false, reason: "Signature mismatch" };
  }

  return { ok: true };
}

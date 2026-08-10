import { schnorr } from "@noble/curves/secp256k1";

export type NostrEvent = {
  id: string;
  pubkey: string; // hex, x-only (32 bytes)
  created_at: number; // unix seconds
  kind: number;
  tags: string[][];
  content: string;
  sig: string; // hex, 64 bytes
};

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** NIP-01 event id: sha256 of the canonical serialized array. */
async function computeEventId(event: NostrEvent): Promise<string> {
  const serialized = JSON.stringify([
    0,
    event.pubkey,
    event.created_at,
    event.kind,
    event.tags,
    event.content,
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Full verification of a signed Nostr event: recomputes the id (catches
 * any tampering with the event content) and checks the BIP340 schnorr
 * signature against the claimed pubkey (catches forgery).
 */
export async function verifyNostrEvent(event: NostrEvent): Promise<boolean> {
  try {
    const expectedId = await computeEventId(event);
    if (expectedId !== event.id) return false;

    return schnorr.verify(hexToBytes(event.sig), hexToBytes(event.id), hexToBytes(event.pubkey));
  } catch {
    return false; // malformed hex, wrong-length keys, etc. — treat as invalid, not a crash
  }
}

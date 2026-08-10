import { decode } from "nostr-tools/nip19";
import { finalizeEvent } from "nostr-tools/pure";
import type { SignedNostrEvent, UnsignedNostrEvent } from "./nip46";

/**
 * Signs an event directly using a pasted nsec, entirely in the browser.
 * The key never leaves this device or gets sent to our backend — only
 * the resulting signature does — but it's still a lower-security option
 * than an extension or bunker, since the raw key briefly exists in this
 * tab's memory. Kept as a fallback for when nothing else works.
 */
export function signWithNsec(nsec: string, event: UnsignedNostrEvent): SignedNostrEvent {
  let decoded;
  try {
    decoded = decode(nsec.trim());
  } catch {
    throw new Error("That doesn't look like a valid nsec.");
  }
  if (decoded.type !== "nsec") {
    throw new Error("That doesn't look like a valid nsec (should start with nsec1...).");
  }
  const signed = finalizeEvent(event, decoded.data as Uint8Array);
  return signed as SignedNostrEvent;
}

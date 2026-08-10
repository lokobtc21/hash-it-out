import { BunkerSigner, parseBunkerInput } from "nostr-tools/nip46";
import { SimplePool } from "nostr-tools/pool";
import { generateSecretKey } from "nostr-tools/pure";

export type UnsignedNostrEvent = {
  kind: number;
  created_at: number;
  tags: string[][];
  content: string;
};

export type SignedNostrEvent = UnsignedNostrEvent & {
  id: string;
  pubkey: string;
  sig: string;
};

/**
 * Connects to a remote signer ("bunker") given a bunker:// connection
 * string, e.g. copied out of Amber or nsec.app. Returns a signEvent
 * function that behaves the same as window.nostr.signEvent, so the rest
 * of the login flow doesn't need to know or care which signing method
 * was used.
 */
export async function connectBunker(
  bunkerInput: string
): Promise<{ signEvent: (event: UnsignedNostrEvent) => Promise<SignedNostrEvent> }> {
  const bunkerPointer = await parseBunkerInput(bunkerInput.trim());
  if (!bunkerPointer) {
    throw new Error("That doesn't look like a valid bunker connection string.");
  }

  // A fresh local keypair used only to encrypt/authenticate the messages
  // exchanged with the remote signer over relays — this is not your
  // Nostr identity, just a session key for this connection.
  const localSecretKey = generateSecretKey();
  const pool = new SimplePool();

  const bunker = BunkerSigner.fromBunker(localSecretKey, bunkerPointer, { pool });
  await bunker.connect();

  return {
    signEvent: async (event: UnsignedNostrEvent) => {
      const signed = await bunker.signEvent(event);
      return signed as SignedNostrEvent;
    },
  };
}

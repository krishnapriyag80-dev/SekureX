import { generateKeyPair, clientEncryptMessage, clientDecryptMessage, deriveQueueId } from "./src/crypto/cryptoEngine.js";

async function run() {
  console.log("=== Testing Frontend CryptoEngine (Curve25519 + AES-256-GCM) ===");

  const bob = generateKeyPair();
  console.log("Bob Public Key Hex:", bob.publicKeyHex, "Length:", bob.publicKeyHex.length);
  if (bob.publicKeyHex.length !== 64) throw new Error("Expected 64 hex chars");

  const qid = deriveQueueId(bob.publicKey);
  console.log("Bob Queue ID:", qid, "Length:", qid.length);
  if (qid.length !== 32) throw new Error("Expected 32 hex chars for queue ID");

  const msg = "Decentralized Blind Messenger Test: Curve25519";
  const encrypted = await clientEncryptMessage({ publicKey: bob.publicKey }, msg);
  console.log("Encrypted queue_id:", encrypted.queue_id);
  console.log("Encrypted cipher_blob length:", encrypted.cipher_blob.length);

  const decrypted = await clientDecryptMessage({ privateKey: bob.privateKey }, encrypted);
  console.log("Decrypted message:", decrypted);

  if (decrypted !== msg) throw new Error("Decryption failed: mismatch!");
  console.log(">>> Frontend CryptoEngine Verified 100% <<<");
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

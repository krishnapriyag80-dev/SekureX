/**
 * test_crypto_suite.js - Automated Cryptographic Verification Test Suite
 * Verifies Curve25519 (X25519) + AES-256-GCM, strict CSPRNG enforcement,
 * deterministic safety numbers, GF(257) Shamir Secret Sharing, and
 * 64 KB ChaCha20-Poly1305 Merkle-Tree file vault encryption.
 */

import {
  fillRandomBytes,
  generateUserIdentity,
  restoreUserIdentity,
  clientEncryptMessage,
  clientDecryptMessage,
  deriveQueueId,
  deriveSafetyNumber,
  splitBinarySecretShamir,
  recoverBinarySecretShamir,
  splitSecretShamir,
  recoverSecretShamir,
  encryptFileIn64KBChunks,
  decryptFileFrom64KBChunks,
  CHUNK_SIZE,
  base64ToBuffer,
} from "./src/crypto/cryptoEngine.js";

let passed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    throw new Error(message);
  }
  console.log(`PASS: ${message}`);
  passed++;
}

async function runAllTests() {
  console.log("================================================================");
  console.log("  SEKUREX AUTOMATED CRYPTOGRAPHY VERIFICATION SUITE");
  console.log("================================================================\n");

  // 1. Strict CSPRNG
  console.log("--- 1. Strict CSPRNG Enforcement ---");
  const rand1 = new Uint8Array(32);
  const rand2 = new Uint8Array(32);
  fillRandomBytes(rand1);
  fillRandomBytes(rand2);
  assert(rand1.some((b) => b !== 0), "CSPRNG fills non-zero entropy");
  assert(
    Buffer.from(rand1).toString("hex") !== Buffer.from(rand2).toString("hex"),
    "CSPRNG generates distinct buffers"
  );

  // 2. Curve25519 (X25519) + AES-256-GCM
  console.log("\n--- 2. Curve25519 (X25519) + HKDF-SHA256 + AES-256-GCM ---");
  const alice = generateUserIdentity("Alice", "Agent");
  const bob = generateUserIdentity("Bob", "Guardian");
  assert(alice.publicKeyBytes.length === 32, "X25519 public key is exactly 32 bytes");
  assert(alice.privateKeyBytes.length === 32, "X25519 private key is exactly 32 bytes");
  assert(alice.publicKeyHex.length === 64, "X25519 public key hex is exactly 64 chars");
  assert(deriveQueueId(bob.publicKeyHex).length === 32, "Blind queue ID is 32 hex chars");

  const secretMessage = "Top Secret Payload: Curve25519 + AES-256-GCM blind relay verified!";
  const encryptedEnvelope = await clientEncryptMessage(bob, secretMessage);
  assert(encryptedEnvelope.cipher_blob.length > 0, "Opaque cipher_blob generated");
  assert(encryptedEnvelope.queue_id === deriveQueueId(bob.publicKeyHex), "Queue ID matches recipient public key hash");

  const decryptedPlaintext = await clientDecryptMessage(bob, encryptedEnvelope);
  assert(decryptedPlaintext === secretMessage, "Decrypted message matches original plaintext");

  const wrongKeyAttempt = await clientDecryptMessage(alice, encryptedEnvelope);
  assert(
    wrongKeyAttempt.includes("Decryption Error"),
    "Wrong private key is rejected by AES-GCM authentication tag"
  );

  const bobRestored = restoreUserIdentity(bob.privateKeyHex, "Bob Restored");
  assert(bobRestored.publicKeyHex === bob.publicKeyHex, "restoreUserIdentity reproduces exact public key");
  assert(bobRestored.queueId === bob.queueId, "restoreUserIdentity reproduces exact blind queue ID");
  assert(bobRestored.sovereignId === bob.sovereignId, "restoreUserIdentity reproduces exact sovereign ID");
  assert((await clientDecryptMessage(bobRestored, encryptedEnvelope)) === secretMessage, "Restored account decrypts original messages");

  // 3. Deterministic Safety Numbers
  console.log("\n--- 3. Deterministic Safety Numbers ---");
  const snAliceView = deriveSafetyNumber(alice.publicKeyHex, bob.publicKeyHex);
  const snBobView = deriveSafetyNumber(bob.publicKeyHex, alice.publicKeyHex);
  assert(snAliceView.split(" ").length === 12, "Safety number has 12 groups of 5 digits");
  assert(snAliceView === snBobView, "Alice and Bob compute identical safety numbers");

  // 4. Lossless (M, N) Threshold Shamir Secret Sharing over GF(257)
  console.log("\n--- 4. (M, N) Threshold Shamir Secret Sharing over GF(257) ---");
  const threshold = 3;
  const totalShares = 5;
  const rawKey = alice.privateKeyBytes; // 32 bytes
  const binaryShares = splitBinarySecretShamir(rawKey, threshold, totalShares);
  assert(binaryShares.length === 5, "Generated 5 armored guardian shares");
  assert(binaryShares[0].startsWith("SEK-SHARE-1-3-"), "Share uses expected armored format");

  const recoveredA = recoverBinarySecretShamir(
    [binaryShares[0], binaryShares[2], binaryShares[4]],
    threshold
  );
  assert(
    Buffer.from(rawKey).equals(Buffer.from(recoveredA)),
    "32-byte key restored byte-for-byte from shares {1, 3, 5}"
  );

  const recoveredB = recoverBinarySecretShamir(
    [binaryShares[1], binaryShares[2], binaryShares[3]],
    threshold
  );
  assert(
    Buffer.from(rawKey).equals(Buffer.from(recoveredB)),
    "32-byte key restored byte-for-byte from shares {2, 3, 4}"
  );

  let thresholdEnforced = false;
  try {
    recoverBinarySecretShamir([binaryShares[0], binaryShares[1]], threshold);
  } catch {
    thresholdEnforced = true;
  }
  assert(thresholdEnforced, "Reconstruction rejects fewer than M threshold shares");

  const seed = "sek_root_identity_seed_2026";
  const textShares = splitSecretShamir(seed, 3, 5);
  const recoveredSeed = recoverSecretShamir([textShares[0], textShares[3], textShares[4]], 3);
  assert(recoveredSeed === seed, "String Shamir split/recover matches original seed");

  // 5. 64 KB ChaCha20-Poly1305 Streaming File Vault + Merkle Tree
  console.log("\n--- 5. 64 KB Streaming AEAD File Vault & Merkle-Tree Integrity ---");
  assert(CHUNK_SIZE === 65536, "Chunk size is exactly 64 KB");
  const mockFileBytes = new Uint8Array(150 * 1024); // 3 chunks
  fillRandomBytes(mockFileBytes);

  const vaultPackage = encryptFileIn64KBChunks(mockFileBytes, "classified.pdf", "application/pdf");
  assert(vaultPackage.totalChunks === 3, "150 KB file chunked into exactly 3 chunks");
  assert(vaultPackage.merkleRootHash.startsWith("0x"), "Merkle Root hash computed");

  const restoredFileBytes = decryptFileFrom64KBChunks(vaultPackage);
  assert(
    Buffer.from(mockFileBytes).equals(Buffer.from(restoredFileBytes)),
    "Decrypted 150 KB file matches original byte-for-byte"
  );

  let tamperingDetected = false;
  try {
    const tampered = JSON.parse(JSON.stringify(vaultPackage));
    const rawChunk = base64ToBuffer(tampered.chunks[0].ciphertextBase64);
    rawChunk[10] ^= 0xff;
    tampered.chunks[0].ciphertextBase64 = Buffer.from(rawChunk).toString("base64");
    decryptFileFrom64KBChunks(tampered);
  } catch {
    tamperingDetected = true;
  }
  assert(tamperingDetected, "Merkle tree rejects tampered ciphertext chunk immediately");

  console.log("\n================================================================");
  console.log(`  ALL ${passed} CRYPTOGRAPHIC VERIFICATION TESTS PASSED (100%)!`);
  console.log("================================================================\n");
}

runAllTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});

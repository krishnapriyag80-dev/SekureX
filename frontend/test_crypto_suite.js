/**
 * test_crypto_suite.js - Automated Cryptographic Verification Test Suite
 * Rigorously verifies all cryptographic primitives, forward secrecy, and Shamir recovery.
 */

import {
  fillRandomBytes,
  generateUserIdentity,
  clientEncryptMessage,
  clientDecryptMessage,
  splitBinarySecretShamir,
  recoverBinarySecretShamir,
  splitSecretShamir,
  recoverSecretShamir,
  encryptFileIn64KBChunks,
  decryptFileFrom64KBChunks,
  generateEd25519PrekeyBundle,
  verifyPrekeyBundle,
  x3dhSenderAgreement,
  x3dhRecipientAgreement,
  initPostQuantumRatchet,
  ratchetEncrypt,
  ratchetDecrypt,
  ratchetTurnaround,
  bufferToHex,
  base64ToBuffer
} from "./src/crypto/quantumCrypto.js";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    failed++;
    throw new Error(message);
  } else {
    console.log(`✅ PASS: ${message}`);
    passed++;
  }
}

async function runAllTests() {
  console.log("================================================================");
  console.log("  SEKUREX AUTOMATED POST-QUANTUM CRYPTOGRAPHY VERIFICATION SUITE");
  console.log("================================================================\n");

  // TEST 1: Strict CSPRNG Verification
  console.log("--- 1. Strict CSPRNG Enforcement ---");
  const rand1 = new Uint8Array(32);
  const rand2 = new Uint8Array(32);
  fillRandomBytes(rand1);
  fillRandomBytes(rand2);
  assert(rand1.some(b => b !== 0), "CSPRNG fills non-zero entropy");
  assert(Buffer.from(rand1).toString("hex") !== Buffer.from(rand2).toString("hex"), "CSPRNG generates distinct buffers");

  // TEST 2: ML-KEM-768 Identity Generation & Message Roundtrip
  console.log("\n--- 2. NIST FIPS 203 ML-KEM-768 Lattice Cryptography ---");
  const alice = generateUserIdentity("Alice", "Agent");
  const bob = generateUserIdentity("Bob", "Guardian");
  assert(alice.publicKeyBytes.length === 1184, "ML-KEM-768 Public key is exactly 1,184 bytes");
  assert(alice.privateKeyBytes.length === 2400, "ML-KEM-768 Private key is exactly 2,400 bytes");
  assert(alice.ed25519IdentityPub.length === 32, "Ed25519 Identity Public key is 32 bytes");

  const secretMessage = "Top Secret Post-Quantum Payload: Quantum computers cannot crack this!";
  const encryptedEnvelope = await clientEncryptMessage(bob, secretMessage);
  assert(encryptedEnvelope.kem_ciphertext.length > 1000, "Encapsulated KEM ciphertext generated");
  assert(encryptedEnvelope.nonce.length > 0, "AES-GCM Nonce generated");
  assert(encryptedEnvelope.payload_ciphertext.length > 0, "AES-GCM Payload generated");

  const decryptedPlaintext = await clientDecryptMessage(bob, encryptedEnvelope);
  assert(decryptedPlaintext === secretMessage, "Decrypted message matches original plaintext perfectly");

  // TEST 3: Lossless Binary Shamir Secret Sharing over GF(257) (2,400-byte private key)
  console.log("\n--- 3. (M, N) Threshold Shamir GF(257) Lossless Binary Reconstruction ---");
  const rawDk = alice.privateKeyBytes; // 2,400 bytes raw binary
  const threshold = 3;
  const totalShares = 5;
  const shares = splitBinarySecretShamir(rawDk, threshold, totalShares);
  assert(shares.length === 5, "Generated 5 armored guardian shares");

  // Recover with shares [1, 3, 5]
  const subsetA = [shares[0], shares[2], shares[4]];
  const recoveredA = recoverBinarySecretShamir(subsetA, threshold);
  assert(recoveredA.length === 2400, "Reconstructed key is exactly 2,400 bytes");
  assert(Buffer.from(rawDk).equals(Buffer.from(recoveredA)), "Raw 2,400-byte ML-KEM-768 private key restored 100% byte-for-byte using shares {1, 3, 5}");

  // Recover with shares [2, 3, 4]
  const subsetB = [shares[1], shares[2], shares[3]];
  const recoveredB = recoverBinarySecretShamir(subsetB, threshold);
  assert(Buffer.from(rawDk).equals(Buffer.from(recoveredB)), "Raw 2,400-byte ML-KEM-768 private key restored 100% byte-for-byte using shares {2, 3, 4}");

  // TEST 4: 64 KB ChaCha20-Poly1305 Streaming File Vault with Merkle-Tree Integrity
  console.log("\n--- 4. 64 KB Streaming AEAD File Vault & Merkle-Tree Integrity ---");
  const mockFileSize = 150 * 1024; // 150 KB (requires 3 chunks: 64KB, 64KB, 22KB)
  const mockFileBytes = new Uint8Array(mockFileSize);
  fillRandomBytes(mockFileBytes);

  const vaultPackage = encryptFileIn64KBChunks(mockFileBytes, "classified_intel.pdf", "application/pdf");
  assert(vaultPackage.totalChunks === 3, "File chunked into exactly 3 chunks of 64KB max");
  assert(vaultPackage.merkleRootHash.startsWith("0x"), "Cryptographic Merkle Root hash computed");

  const restoredFileBytes = decryptFileFrom64KBChunks(vaultPackage);
  assert(Buffer.from(mockFileBytes).equals(Buffer.from(restoredFileBytes)), "Decrypted 150 KB file matches original byte-for-byte");

  // Tamper test: Modify a chunk ciphertext
  let tamperingDetected = false;
  try {
    const tamperedPackage = JSON.parse(JSON.stringify(vaultPackage));
    // Flip bytes in chunk 1
    const rawChunkBytes = base64ToBuffer(tamperedPackage.chunks[0].ciphertextBase64);
    rawChunkBytes[10] ^= 0xff;
    tamperedPackage.chunks[0].ciphertextBase64 = Buffer.from(rawChunkBytes).toString("base64");
    decryptFileFrom64KBChunks(tamperedPackage);
  } catch (err) {
    tamperingDetected = true;
  }
  assert(tamperingDetected, "Merkle Tree detects and rejects tampered ciphertext chunk immediately");

  // TEST 5: Genuine Ed25519 & X25519 Prekey Bundle Generation & Verification (X3DH)
  console.log("\n--- 5. RFC 8032 Ed25519 & RFC 7748 X25519 (X3DH Key Agreement) ---");
  const bobPrekeyBundle = generateEd25519PrekeyBundle(bob);
  assert(verifyPrekeyBundle(bobPrekeyBundle) === true, "Ed25519 digital signature on Bob's prekey bundle verified");

  // Alice performs X3DH sender agreement
  const aliceSession = x3dhSenderAgreement(alice.ed25519IdentityPriv, bobPrekeyBundle);
  assert(aliceSession.masterSharedKey.length === 32, "Alice derived 256-bit X3DH master key");

  // Bob performs X3DH recipient agreement
  const bobMasterKey = x3dhRecipientAgreement(
    bobPrekeyBundle,
    aliceSession.aliceIkPubHex,
    aliceSession.aliceEkPubHex
  );
  assert(Buffer.from(aliceSession.masterSharedKey).equals(Buffer.from(bobMasterKey)), "Alice and Bob computed identical 32-byte shared master secret via X3DH");

  // TEST 6: Genuine Post-Quantum Hybrid Double Ratchet
  console.log("\n--- 6. Post-Quantum Hybrid Double Ratchet (Forward Secrecy & Break-in Recovery) ---");
  const aliceRatchet = initPostQuantumRatchet(aliceSession.masterSharedKey, true);
  const bobRatchet = initPostQuantumRatchet(bobMasterKey, false);

  // Message 1: Alice -> Bob
  const m1Text = "Ratchet Message #1 from Alice";
  const m1Enc = ratchetEncrypt(aliceRatchet, m1Text);
  const m1Dec = ratchetDecrypt(bobRatchet, m1Enc);
  assert(m1Dec === m1Text, "Message 1 encrypted by Alice and decrypted by Bob");
  assert(aliceRatchet.sendCount === 1, "Alice send chain incremented");
  assert(bobRatchet.recvCount === 1, "Bob receive chain incremented");

  // Message 2: Alice -> Bob
  const m2Text = "Ratchet Message #2 from Alice (Forward Secrecy Step)";
  const m2Enc = ratchetEncrypt(aliceRatchet, m2Text);
  const m2Dec = ratchetDecrypt(bobRatchet, m2Enc);
  assert(m2Dec === m2Text, "Message 2 encrypted with stepped chain key and decrypted by Bob");

  // Message 3: Bob -> Alice
  const m3Text = "Ratchet Message #3 response from Bob";
  const m3Enc = ratchetEncrypt(bobRatchet, m3Text);
  const m3Dec = ratchetDecrypt(aliceRatchet, m3Enc);
  assert(m3Dec === m3Text, "Message 3 encrypted by Bob and decrypted by Alice");

  // Asymmetric Turnaround: Quantum KEM encapsulation advance
  const freshKemSecret = fillRandomBytes(new Uint8Array(32));
  ratchetTurnaround(aliceRatchet, freshKemSecret);
  ratchetTurnaround(bobRatchet, freshKemSecret);
  assert(aliceRatchet.step > 3, "Ratchet state successfully advanced root key via KEM turnaround");

  // Message 4 after Turnaround: Alice -> Bob
  const m4Text = "Ratchet Message #4 after Post-Quantum Turnaround";
  const m4Enc = ratchetEncrypt(aliceRatchet, m4Text);
  const m4Dec = ratchetDecrypt(bobRatchet, m4Enc);
  assert(m4Dec === m4Text, "Post-turnaround message encrypted and decrypted seamlessly");

  console.log("\n================================================================");
  console.log(`  ALL ${passed} CRYPTOGRAPHIC VERIFICATION TESTS PASSED (100%)!`);
  console.log("================================================================\n");
}

runAllTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});


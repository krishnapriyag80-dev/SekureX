/**
 * test_double_ratchet.js - Verification suite for Authenticated X25519 Double Ratchet (v3)
 */

import {
  generateUserIdentity,
  base64ToBuffer,
  bufferToBase64,
} from "./src/crypto/cryptoEngine.js";
import {
  ratchetEncryptMessage,
  ratchetDecryptMessage,
  parseRatchetEnvelope,
  serializeRatchetState,
  deserializeRatchetState,
  getRatchetSummary,
  encryptRatchetMapAtRest,
  decryptRatchetMapAtRest,
  padPlaintextBytes,
  unpadPlaintextBytes,
  encryptMessagesAtRest,
  decryptMessagesAtRest,
} from "./src/crypto/doubleRatchet.js";

let passed = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    throw new Error(msg);
  }
  console.log("PASS:", msg);
  passed++;
}

function assertThrows(fn, msg) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, msg);
}

const alice = generateUserIdentity("Alice");
const bob = generateUserIdentity("Bob");
const eve = generateUserIdentity("Eve");

let aliceState = null;
let bobState = null;

console.log("=== 1. Bootstrap + Sender Authentication ===");
const a1 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "Hello Bob (A0)");
aliceState = a1.nextState;
assert(parseRatchetEnvelope(a1.envelope)?.v === "3", "Envelope is v3 Double Ratchet");
assert(a1.envelope.meta.authenticated === true, "Envelope marks sender authentication");

const bRecv1 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, a1.envelope);
bobState = bRecv1.nextState;
assert(bRecv1.plaintext === "Hello Bob (A0)", "Bob decrypted Alice bootstrap message A0");
assert(bRecv1.senderPubHex === alice.publicKeyHex, "Authenticated sender pubkey matches Alice");
assert(bRecv1.dhStep === 2, "Bob advanced to DH step 2 after bootstrap");

// Eve tries to spoof Alice to Bob using Bob's public key
console.log("\n=== 2. Sender Spoofing & Header Tampering Resistance ===");
const eveForged = ratchetEncryptMessage(eve.privateKeyBytes, eve.publicKeyBytes, bob.publicKeyBytes, null, "Fake msg from Alice");
const forgedParsed = JSON.parse(new TextDecoder().decode(base64ToBuffer(eveForged.envelope.cipher_blob)));
forgedParsed.sender_pub = alice.publicKeyHex; // Spoof sender identity!
const spoofedEnv = {
  ...eveForged.envelope,
  cipher_blob: bufferToBase64(new TextEncoder().encode(JSON.stringify(forgedParsed))),
};
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, spoofedEnv),
  "Spoofed sender_pub rejected by static-DH + AAD + GCM tag"
);

// Header tampering (modify n)
const a2 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "Second msg (A1)");
aliceState = a2.nextState;
const tamperedParsed = JSON.parse(new TextDecoder().decode(base64ToBuffer(a2.envelope.cipher_blob)));
tamperedParsed.n = 99;
const tamperedEnv = {
  ...a2.envelope,
  cipher_blob: bufferToBase64(new TextEncoder().encode(JSON.stringify(tamperedParsed))),
};
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, tamperedEnv),
  "Tampered header index n rejected by AES-GCM AAD"
);

console.log("\n=== 3. Multi-Turn DH Ratchet Ping-Pong (Forward Secrecy & Break-In Recovery) ===");
const b1 = ratchetEncryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, alice.publicKeyBytes, bobState, "Reply from Bob (B0)");
bobState = b1.nextState;
const aRecv1 = ratchetDecryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, aliceState, b1.envelope);
aliceState = aRecv1.nextState;
assert(aRecv1.plaintext === "Reply from Bob (B0)", "Alice decrypted Bob reply B0 (DH turn)");
assert(getRatchetSummary(aliceState).forwardSecrecy === true, "Alice has full DH forward secrecy active");

const a3 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "After turn (A2)");
aliceState = a3.nextState;
const bRecv3 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, a3.envelope);
bobState = bRecv3.nextState;
assert(bRecv3.plaintext === "After turn (A2)", "Bob decrypted A2 after DH ratchet turn");

// Check DH pub rotated on Alice!
const dhA1 = parseRatchetEnvelope(a1.envelope).dh_pub;
const dhA3 = parseRatchetEnvelope(a3.envelope).dh_pub;
assert(dhA1 !== dhA3, "Alice rotated fresh X25519 DH ratchet public key on reply turn");

console.log("\n=== 4. Replay Rejection ===");
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, a3.envelope),
  "Replayed message A2 rejected immediately"
);

console.log("\n=== 5. Out-of-Order Message Delivery (Skipped Keys) ===");
const m0 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "Out-of-order #0");
aliceState = m0.nextState;
const m1 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "Out-of-order #1");
aliceState = m1.nextState;
const m2 = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, aliceState, "Out-of-order #2");
aliceState = m2.nextState;

// Deliver m2 first, then m0, then m1 (note: a2 from Test 2 was dropped before the DH turn, so its skipped key is also retained!)
const r2 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, m2.envelope);
bobState = r2.nextState;
assert(r2.plaintext === "Out-of-order #2", "Delivered msg #2 first");
assert(getRatchetSummary(bobState).skippedCount === 3, "Stored skipped keys for dropped a2 + m0 + m1");

const r0 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, m0.envelope);
bobState = r0.nextState;
assert(r0.plaintext === "Out-of-order #0" && r0.outOfOrder === true, "Decrypted delayed msg #0");
assert(getRatchetSummary(bobState).skippedCount === 2, "Deleted consumed skipped key #0");

const r1 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, m1.envelope);
bobState = r1.nextState;
assert(r1.plaintext === "Out-of-order #1" && r1.outOfOrder === true, "Decrypted delayed msg #1");
assert(getRatchetSummary(bobState).skippedCount === 1, "Only dropped a2 skipped key remains");

// Late delivery of original untampered a2 across a DH ratchet turn!
const rLateA2 = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, a2.envelope);
bobState = rLateA2.nextState;
assert(rLateA2.plaintext === "Second msg (A1)" && rLateA2.outOfOrder === true, "Late msg a2 decrypted across DH turn");
assert(getRatchetSummary(bobState).skippedCount === 0, "All skipped keys purged after use");

console.log("\n=== 6. Replay of Consumed Skipped Key Rejected ===");
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, m0.envelope),
  "Replayed out-of-order msg #0 rejected after key deletion"
);

console.log("\n=== 7. Serialization Roundtrip Persistence ===");
const savedAlice = deserializeRatchetState(JSON.parse(JSON.stringify(serializeRatchetState(aliceState))));
const savedBob = deserializeRatchetState(JSON.parse(JSON.stringify(serializeRatchetState(bobState))));
const mPersist = ratchetEncryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, alice.publicKeyBytes, savedBob, "After reload!");
const rPersist = ratchetDecryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, savedAlice, mPersist.envelope);
assert(rPersist.plaintext === "After reload!", "Ratchet works seamlessly after JSON serialize/deserialize");

console.log("\n=== 8. Simultaneous-Open Bootstrap ===");
const sAlice = generateUserIdentity("SimAlice");
const sBob = generateUserIdentity("SimBob");
let sAState = null;
let sBState = null;
const simA0 = ratchetEncryptMessage(sAlice.privateKeyBytes, sAlice.publicKeyBytes, sBob.publicKeyBytes, sAState, "Sim A0");
sAState = simA0.nextState;
const simB0 = ratchetEncryptMessage(sBob.privateKeyBytes, sBob.publicKeyBytes, sAlice.publicKeyBytes, sBState, "Sim B0");
sBState = simB0.nextState;
const simARecv = ratchetDecryptMessage(sAlice.privateKeyBytes, sAlice.publicKeyBytes, sAState, simB0.envelope);
sAState = simARecv.nextState;
const simBRecv = ratchetDecryptMessage(sBob.privateKeyBytes, sBob.publicKeyBytes, sBState, simA0.envelope);
sBState = simBRecv.nextState;
assert(simARecv.plaintext === "Sim B0" && simBRecv.plaintext === "Sim A0", "Simultaneous first messages both decrypt cleanly");

console.log("\n=== 9. Encrypted-at-Rest Ratchet Storage ===");
const mapObj = { [bob.publicKeyHex]: serializeRatchetState(aliceState) };
const encStore = encryptRatchetMapAtRest(mapObj, alice.privateKeyBytes);
assert(encStore.includes("v1-aes256gcm"), "Ratchet store uses AES-256-GCM envelope");
assert(!encStore.includes(mapObj[bob.publicKeyHex].rk), "Raw root key is NOT present in encrypted storage");
const decStore = decryptRatchetMapAtRest(encStore, alice.privateKeyBytes);
assert(decStore[bob.publicKeyHex].rk === mapObj[bob.publicKeyHex].rk, "Encrypted ratchet store decrypts cleanly with owner key");
assertThrows(
  () => decryptRatchetMapAtRest(encStore, eve.privateKeyBytes),
  "Wrong private key cannot decrypt ratchet store"
);

console.log("\n=== 10. Post-Reinstall Resync & Boot Replay Protection ===");
// Replay of Alice's very first bootstrap message A0 must be rejected
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, a1.envelope),
  "Replay of previously seen boot DH key is strictly rejected"
);
// Brand-new bootstrap flight after Alice reinstalls with the same identity keypair resyncs cleanly
const aliceFreshBoot = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, null, "Alice reinstalled!");
const bobResynced = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, aliceFreshBoot.envelope);
assert(bobResynced.plaintext === "Alice reinstalled!" && bobResynced.resynced === true, "Brand-new post-reinstall bootstrap resyncs safely");

console.log("\n=== 11. Signal-Style Block-Bucket Message Padding ===");
const padShort = padPlaintextBytes(new TextEncoder().encode("Hi"));
const padMed = padPlaintextBytes(new TextEncoder().encode("A".repeat(180)));
const padLarge = padPlaintextBytes(new TextEncoder().encode("B".repeat(300)));
assert(padShort.length === 256 && padMed.length === 256, "Short and 180-byte messages pad to identical 256-byte bucket");
assert(padLarge.length === 512, "300-byte message pads cleanly to 512-byte bucket");
assert(new TextDecoder().decode(unpadPlaintextBytes(padShort)) === "Hi", "Unpad restores exact short plaintext");
assert(new TextDecoder().decode(unpadPlaintextBytes(padLarge)) === "B".repeat(300), "Unpad restores exact 300-byte plaintext");
const legacyRaw = new TextEncoder().encode("Legacy unpadded text");
assert(new TextDecoder().decode(unpadPlaintextBytes(legacyRaw)) === "Legacy unpadded text", "Legacy unpadded bytes remain compatible");

const ctShort = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, null, "Hi");
const ctMed = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, null, "X".repeat(180));
assert(
  base64ToBuffer(ctShort.envelope.payload_ciphertext).length === base64ToBuffer(ctMed.envelope.payload_ciphertext).length,
  "Relay ciphertext byte length is identical for 'Hi' vs 180-char message (traffic-analysis resistance)"
);

console.log("\n=== 12. AES-256-GCM Encrypted Chat History at Rest ===");
const sampleHistory = { peer_bob: [{ id: "m1", text: "Top secret meeting at 5pm", isOutgoing: true }] };
const encHistory = encryptMessagesAtRest(sampleHistory, alice.privateKeyBytes);
assert(encHistory.format === "sekurex-msg-store-v1-aes256gcm", "Chat history uses AES-256-GCM envelope");
assert(!JSON.stringify(encHistory).includes("Top secret meeting"), "Plaintext chat message is NOT readable at rest");
const decHistory = decryptMessagesAtRest(encHistory, alice.privateKeyBytes);
assert(decHistory.peer_bob[0].text === "Top secret meeting at 5pm", "Owner private key decrypts stored chat history cleanly");
assertThrows(
  () => decryptMessagesAtRest(encHistory, eve.privateKeyBytes),
  "Wrong private key cannot decrypt stored chat history"
);

console.log("\n=== 13. Authenticated v3 Control Envelopes (Receipt & Call Spoofing Protection) ===");
const v3Receipt = ratchetEncryptMessage(alice.privateKeyBytes, alice.publicKeyBytes, bob.publicKeyBytes, null, JSON.stringify({ readReceipt: { msgIds: ["m1"] } }));
const bobParsedReceipt = ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, v3Receipt.envelope);
assert(bobParsedReceipt.authenticated === true && JSON.parse(bobParsedReceipt.plaintext).readReceipt.msgIds[0] === "m1", "Bob accepts authenticated v3 read receipt from Alice");
const eveSpoofReceipt = ratchetEncryptMessage(eve.privateKeyBytes, eve.publicKeyBytes, bob.publicKeyBytes, null, JSON.stringify({ readReceipt: { msgIds: ["m1"] } }));
const spoofRJson = JSON.parse(new TextDecoder().decode(base64ToBuffer(eveSpoofReceipt.envelope.cipher_blob)));
spoofRJson.sender_pub = alice.publicKeyHex;
const spoofREnv = { ...eveSpoofReceipt.envelope, cipher_blob: bufferToBase64(new TextEncoder().encode(JSON.stringify(spoofRJson))) };
assertThrows(
  () => ratchetDecryptMessage(bob.privateKeyBytes, bob.publicKeyBytes, bobState, spoofREnv),
  "Spoofed read receipt claiming Alice identity is strictly rejected"
);

console.log(`\n================================================================`);
console.log(`  ALL ${passed} DOUBLE RATCHET v3 SECURITY TESTS PASSED (100%)!`);
console.log(`================================================================`);

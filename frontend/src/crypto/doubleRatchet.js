/**
 * doubleRatchet.js - Authenticated X25519 Double Ratchet (Protocol v3)
 *
 * Implements:
 * 1. Sender Authentication: static-to-static X25519 DH mixed into the initial
 *    root key via HKDF-SHA256 (only holders of senderIdPriv & recipientIdPub
 *    can derive the initial session key; prevents sender spoofing without
 *    needing a central key server or changing 64-hex QR codes).
 * 2. Diffie-Hellman Ratchet: every reply turn rotates X25519 ratchet keypairs,
 *    providing forward secrecy and post-compromise (break-in) recovery after
 *    the initial handshake roundtrip.
 * 3. Symmetric KDF Chain: HMAC-SHA256 chain key stepping derives a unique
 *    single-use 256-bit AES-GCM message key for every message.
 * 4. Associated Data (AAD): protocol version, sender pubkey, ratchet dh_pub,
 *    pn, n, boot flag, and blind queue_id are bound into the AES-256-GCM tag.
 * 5. Out-of-Order Handling: bounded skipped-message-key map (MAX_SKIP = 50),
 *    deleted immediately upon consumption.
 *
 * Honest scope note: Without a server prekey bundle (SPK/OPK), the very first
 * bootstrap flight before the peer replies once encrypts against the peer's
 * static identity X25519 key. Once both peers exchange one reply, every
 * subsequent turn rotates fresh DH ratchet keys on both sides.
 */

import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  fillRandomBytes,
  bufferToBase64,
  base64ToBuffer,
  bufferToHex,
  hexToBuffer,
  deriveQueueId,
} from "./cryptoEngine.js";

const DR_VERSION = "3";
const DR_INIT_INFO = new TextEncoder().encode("sekurex-v3-dr-init");
const DR_RK_INFO = new TextEncoder().encode("sekurex-v3-dr-rk");
const DR_STORE_INFO = new TextEncoder().encode("sekurex-v3-ratchet-storage");
const MSG_STORE_INFO = new TextEncoder().encode("sekurex-v3-message-storage");
const MSG_STORE_SALT = new TextEncoder().encode("sekurex-v3-message-storage-salt-v1");
const PAD_MAGIC = new Uint8Array([0x53, 0x58, 0x50, 0x01]); // "SXP\x01"
const PAD_BUCKETS = [256, 512, 1024, 2048, 4096];

/**
 * Signal-style block-bucket plaintext padding for traffic-analysis resistance.
 * Hides exact message length (e.g. "Hi" vs a 200-char sentence both encrypt to 256 bytes).
 */
export function padPlaintextBytes(rawBytes) {
  const payloadLen = rawBytes.length;
  const totalNeeded = 8 + payloadLen; // 4-byte magic + 4-byte BE length + payload
  let targetSize = PAD_BUCKETS.find((b) => b >= totalNeeded);
  if (!targetSize) {
    targetSize = Math.ceil(totalNeeded / 4096) * 4096;
  }
  const padded = new Uint8Array(targetSize);
  padded.set(PAD_MAGIC, 0);
  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
  view.setUint32(4, payloadLen, false);
  padded.set(rawBytes, 8);
  return padded;
}

/**
 * Removes SXP block-bucket padding (backward compatible with legacy unpadded payloads).
 */
export function unpadPlaintextBytes(bytes) {
  if (
    bytes.length >= 8 &&
    bytes[0] === PAD_MAGIC[0] &&
    bytes[1] === PAD_MAGIC[1] &&
    bytes[2] === PAD_MAGIC[2] &&
    bytes[3] === PAD_MAGIC[3]
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const payloadLen = view.getUint32(4, false);
    if (8 + payloadLen > bytes.length) {
      throw new Error("Invalid message padding length.");
    }
    return bytes.slice(8, 8 + payloadLen);
  }
  return bytes;
}

/**
 * Encrypts local chat history/attachments at rest with AES-256-GCM
 * using a domain-separated key derived via HKDF-SHA256 from the user's private key.
 */
export function encryptMessagesAtRest(messagesObj, myIdPrivInput) {
  const priv = toKey32(myIdPrivInput, "storage private key");
  const key = hkdf(sha256, priv, MSG_STORE_SALT, MSG_STORE_INFO, 32);
  const iv = new Uint8Array(12);
  fillRandomBytes(iv);
  const plainBytes = new TextEncoder().encode(JSON.stringify(messagesObj || {}));
  const ct = gcm(key, iv).encrypt(plainBytes);
  return {
    format: "sekurex-msg-store-v1-aes256gcm",
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(ct),
  };
}

/**
 * Decrypts local chat history stored via encryptMessagesAtRest.
 * Throws if wrong key or tampered ciphertext.
 */
export function decryptMessagesAtRest(storedValue, myIdPrivInput) {
  if (!storedValue || typeof storedValue !== "object") return {};
  if (storedValue.format !== "sekurex-msg-store-v1-aes256gcm") {
    // Legacy unencrypted object — caller should immediately re-encrypt on next save
    return storedValue;
  }
  const priv = toKey32(myIdPrivInput, "storage private key");
  const key = hkdf(sha256, priv, MSG_STORE_SALT, MSG_STORE_INFO, 32);
  const iv = base64ToBuffer(storedValue.iv);
  const ct = base64ToBuffer(storedValue.ciphertext);
  const plainBytes = gcm(key, iv).decrypt(ct);
  return JSON.parse(new TextDecoder().decode(plainBytes));
}
const CK_MSG_INPUT = new Uint8Array([0x01]);
const CK_NEXT_INPUT = new Uint8Array([0x02]);
const MAX_SKIP = 50;
const MAX_STORED_SKIPPED = 150;
const MAX_SEEN_BOOT_DH = 20;

function toKey32(input, label = "key") {
  let bytes;
  if (input instanceof Uint8Array) {
    bytes = input;
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else if (typeof input === "string") {
    const clean = input.replace(/^0x/, "").trim();
    if (clean.length === 64 && /^[0-9a-fA-F]+$/.test(clean)) {
      bytes = hexToBuffer(clean);
    } else {
      bytes = base64ToBuffer(clean);
    }
  } else {
    throw new Error(`Invalid ${label} input.`);
  }
  if (bytes.length !== 32) {
    throw new Error(`Invalid ${label} length: expected 32 bytes, got ${bytes.length}`);
  }
  return new Uint8Array(bytes);
}

function generateDH() {
  const priv = x25519.utils.randomPrivateKey();
  const pub = x25519.getPublicKey(priv);
  return { priv, pub };
}

function kdfInit(myIdPriv, myIdPub, peerIdPub) {
  const dhStatic = x25519.getSharedSecret(myIdPriv, peerIdPub);
  const myHex = bufferToHex(myIdPub);
  const peerHex = bufferToHex(peerIdPub);
  const salt = new Uint8Array(64);
  if (myHex <= peerHex) {
    salt.set(myIdPub, 0);
    salt.set(peerIdPub, 32);
  } else {
    salt.set(peerIdPub, 0);
    salt.set(myIdPub, 32);
  }
  return hkdf(sha256, dhStatic, salt, DR_INIT_INFO, 32);
}

function kdfRK(rk, dhOut) {
  const out = hkdf(sha256, dhOut, rk, DR_RK_INFO, 64);
  return {
    rk: out.slice(0, 32),
    ck: out.slice(32, 64),
  };
}

function kdfCK(ck) {
  const mk = hmac(sha256, ck, CK_MSG_INPUT);
  const nextCK = hmac(sha256, ck, CK_NEXT_INPUT);
  return { mk, ck: nextCK };
}

function buildAAD(header, queueId) {
  const arr = [
    header.v,
    header.sender_pub,
    header.dh_pub,
    header.pn,
    header.n,
    header.boot ? 1 : 0,
    queueId,
  ];
  return new TextEncoder().encode(JSON.stringify(arr));
}

function cloneSkipped(skipped) {
  const out = {};
  if (skipped && typeof skipped === "object") {
    for (const [k, v] of Object.entries(skipped)) {
      out[k] = new Uint8Array(v);
    }
  }
  return out;
}

function pruneSkipped(skipped) {
  const keys = Object.keys(skipped);
  if (keys.length <= MAX_STORED_SKIPPED) return;
  const excess = keys.length - MAX_STORED_SKIPPED;
  for (let i = 0; i < excess; i++) {
    delete skipped[keys[i]];
  }
}

function skipMessageKeys(ck, startN, targetN, dhPubB64, skipped) {
  if (!ck) return null;
  if (targetN - startN > MAX_SKIP) {
    throw new Error(`Too many skipped messages (${targetN - startN} > ${MAX_SKIP}).`);
  }
  let curCK = new Uint8Array(ck);
  for (let i = startN; i < targetN; i++) {
    const stepped = kdfCK(curCK);
    skipped[`${dhPubB64}:${i}`] = stepped.mk;
    curCK = stepped.ck;
  }
  pruneSkipped(skipped);
  return curCK;
}

/**
 * Checks whether an incoming envelope uses the v3 Authenticated Double Ratchet format.
 */
export function parseRatchetEnvelope(messageEnvelope) {
  if (!messageEnvelope) return null;
  if (messageEnvelope.cipher_blob && typeof messageEnvelope.cipher_blob === "string") {
    try {
      const rawJson = new TextDecoder().decode(base64ToBuffer(messageEnvelope.cipher_blob));
      const parsed = JSON.parse(rawJson);
      if (parsed && parsed.v === DR_VERSION && parsed.sender_pub && parsed.dh_pub && parsed.ciphertext) {
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Creates a fresh initiator session state for sending to a peer whose static X25519 pubkey is known.
 */
export function createInitiatorRatchetState(myIdPrivInput, myIdPubInput, peerIdPubInput) {
  const myIdPriv = toKey32(myIdPrivInput, "sender private key");
  const myIdPub = toKey32(myIdPubInput, "sender public key");
  const peerIdPub = toKey32(peerIdPubInput, "recipient public key");

  const baseRK = kdfInit(myIdPriv, myIdPub, peerIdPub);
  const dhs = generateDH();
  const dhBoot = x25519.getSharedSecret(dhs.priv, peerIdPub);
  const { rk, ck: cks } = kdfRK(baseRK, dhBoot);

  return {
    v: DR_VERSION,
    peerPubHex: bufferToHex(peerIdPub),
    rk,
    dhs,
    dhr: peerIdPub,
    cks,
    ckr: null,
    ns: 0,
    nr: 0,
    pn: 0,
    step: 1,
    bootstrap: true,
    bootRecv: null,
    seenBootDH: [],
    skipped: {},
  };
}

/**
 * Encrypts plaintext using the Authenticated X25519 Double Ratchet (v3).
 * Returns the wire envelope, the updated ratchet state (caller MUST persist it), and metadata.
 */
export function ratchetEncryptMessage(
  myIdPrivInput,
  myIdPubInput,
  peerIdPubInput,
  existingState,
  plaintext
) {
  const myIdPriv = toKey32(myIdPrivInput, "sender private key");
  const myIdPub = toKey32(myIdPubInput, "sender public key");
  const peerIdPub = toKey32(peerIdPubInput, "recipient public key");
  const myPubHex = bufferToHex(myIdPub);
  const queueId = deriveQueueId(peerIdPub);

  const state = existingState
    ? {
        ...existingState,
        rk: new Uint8Array(existingState.rk),
        dhs: {
          priv: new Uint8Array(existingState.dhs.priv),
          pub: new Uint8Array(existingState.dhs.pub),
        },
        dhr: existingState.dhr ? new Uint8Array(existingState.dhr) : null,
        cks: existingState.cks ? new Uint8Array(existingState.cks) : null,
        ckr: existingState.ckr ? new Uint8Array(existingState.ckr) : null,
        bootRecv: existingState.bootRecv
          ? {
              dhPubB64: existingState.bootRecv.dhPubB64,
              ck: new Uint8Array(existingState.bootRecv.ck),
              nr: existingState.bootRecv.nr,
            }
          : null,
        skipped: cloneSkipped(existingState.skipped),
      }
    : createInitiatorRatchetState(myIdPriv, myIdPub, peerIdPub);

  // If state had no sending chain (edge case), perform a DH sending step against state.dhr
  if (!state.cks) {
    state.pn = state.ns;
    state.ns = 0;
    state.dhs = generateDH();
    const dhOut = x25519.getSharedSecret(state.dhs.priv, state.dhr);
    const derived = kdfRK(state.rk, dhOut);
    state.rk = derived.rk;
    state.cks = derived.ck;
    state.step += 1;
    state.bootstrap = false;
  }

  const { mk, ck: nextCKS } = kdfCK(state.cks);
  const msgNum = state.ns;
  const dhPubB64 = bufferToBase64(state.dhs.pub);
  const header = {
    v: DR_VERSION,
    sender_pub: myPubHex,
    dh_pub: dhPubB64,
    pn: state.pn,
    n: msgNum,
    boot: !!state.bootstrap,
  };

  const nonce = new Uint8Array(12);
  fillRandomBytes(nonce);
  const aad = buildAAD(header, queueId);
  const paddedPlain = padPlaintextBytes(new TextEncoder().encode(plaintext));
  const ciphertext = gcm(mk, nonce, aad).encrypt(paddedPlain);

  const packagePayload = {
    ...header,
    nonce: bufferToBase64(nonce),
    ciphertext: bufferToBase64(ciphertext),
  };
  const cipherBlob = bufferToBase64(new TextEncoder().encode(JSON.stringify(packagePayload)));

  const nextState = {
    ...state,
    cks: nextCKS,
    ns: msgNum + 1,
  };

  return {
    envelope: {
      queue_id: queueId,
      recipient_id: bufferToHex(peerIdPub),
      kem_ciphertext: dhPubB64,
      nonce: packagePayload.nonce,
      payload_ciphertext: packagePayload.ciphertext,
      cipher_blob: cipherBlob,
      timestamp: Date.now() / 1000,
      meta: {
        queueId,
        protocol: "X25519-DoubleRatchet-v3",
        authenticated: true,
        dhStep: nextState.step,
        msgNum,
        prevChainLen: state.pn,
        dhPubPreview: bufferToHex(state.dhs.pub).slice(0, 16) + "...",
        rootKeyPreview: "0x" + bufferToHex(nextState.rk).slice(0, 12),
        rawPlaintext: plaintext,
        cryptoStandard: "Authenticated X25519 Double Ratchet (v3) + AES-256-GCM",
      },
    },
    nextState,
  };
}

function decryptWithMK(mk, nonceB64, ciphertextB64, header, queueId) {
  const nonce = base64ToBuffer(nonceB64);
  const ciphertext = base64ToBuffer(ciphertextB64);
  const aad = buildAAD(header, queueId);
  const plainBytes = unpadPlaintextBytes(gcm(mk, nonce, aad).decrypt(ciphertext));
  return new TextDecoder().decode(plainBytes);
}

/**
 * Decrypts an incoming v3 Authenticated Double Ratchet envelope.
 * Throws if authentication, AAD, sender identity DH, or message key fails.
 * Never mutates existingState; returns nextState only AFTER decryption succeeds.
 */
export function ratchetDecryptMessage(myIdPrivInput, myIdPubInput, existingState, messageEnvelope) {
  const parsed = parseRatchetEnvelope(messageEnvelope);
  if (!parsed) {
    throw new Error("Envelope is not a valid Double Ratchet v3 payload.");
  }

  const myIdPriv = toKey32(myIdPrivInput, "recipient private key");
  const myIdPub = toKey32(myIdPubInput, "recipient public key");
  const senderIdPub = toKey32(parsed.sender_pub, "sender public key");
  const incomingDHPub = toKey32(parsed.dh_pub, "ratchet DH public key");
  const senderPubHex = bufferToHex(senderIdPub);
  const incomingDHB64 = bufferToBase64(incomingDHPub);
  const queueId = deriveQueueId(myIdPub);

  const header = {
    v: DR_VERSION,
    sender_pub: senderPubHex,
    dh_pub: incomingDHB64,
    pn: Number(parsed.pn) || 0,
    n: Number(parsed.n) || 0,
    boot: !!parsed.boot,
  };

  if (header.n < 0 || header.pn < 0) {
    throw new Error("Invalid negative ratchet message index.");
  }

  const skipped = cloneSkipped(existingState?.skipped);
  const skipKey = `${incomingDHB64}:${header.n}`;

  // 1. Out-of-order skipped message key lookup (deleted immediately after use)
  if (skipped[skipKey]) {
    const mk = skipped[skipKey];
    const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);
    delete skipped[skipKey];
    const nextState = existingState
      ? { ...existingState, skipped }
      : null;
    return {
      plaintext,
      nextState,
      senderPubHex,
      authenticated: true,
      protocol: "X25519-DoubleRatchet-v3",
      dhStep: nextState?.step || 1,
      msgNum: header.n,
      outOfOrder: true,
    };
  }

  // 2. Bootstrap flight from initiator (header.boot === true)
  if (header.boot) {
    // Handle simultaneous-open: if we already created an initiator bootstrap state AND haven't
    // received a non-bootstrap turn yet, decrypt via an isolated bootstrap receiving chain.
    if (existingState && existingState.bootstrap) {
      const sameBoot = existingState.bootRecv && existingState.bootRecv.dhPubB64 === incomingDHB64;
      let bootCK;
      let bootNR;
      if (sameBoot) {
        bootCK = new Uint8Array(existingState.bootRecv.ck);
        bootNR = existingState.bootRecv.nr;
      } else {
        const baseRK = kdfInit(myIdPriv, myIdPub, senderIdPub);
        const dhBoot = x25519.getSharedSecret(myIdPriv, incomingDHPub);
        bootCK = kdfRK(baseRK, dhBoot).ck;
        bootNR = 0;
      }

      if (header.n < bootNR) {
        throw new Error("Replay or duplicate bootstrap message rejected.");
      }

      const steppedCK = skipMessageKeys(bootCK, bootNR, header.n, incomingDHB64, skipped);
      const { mk, ck: nextBootCK } = kdfCK(steppedCK);
      const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);

      // Move off bootstrap cleanly so our next reply performs a real DH ratchet step
      const baseRK = kdfInit(myIdPriv, myIdPub, senderIdPub);
      const dhBoot = x25519.getSharedSecret(myIdPriv, incomingDHPub);
      const { rk: rkAfterBoot } = kdfRK(baseRK, dhBoot);
      const newDHS = generateDH();
      const dhSend = x25519.getSharedSecret(newDHS.priv, incomingDHPub);
      const { rk: rkSend, ck: cksSend } = kdfRK(rkAfterBoot, dhSend);

      const nextState = {
        ...existingState,
        v: DR_VERSION,
        peerPubHex: senderPubHex,
        rk: rkSend,
        dhs: newDHS,
        dhr: incomingDHPub,
        cks: cksSend,
        ckr: nextBootCK,
        ns: 0,
        nr: header.n + 1,
        pn: existingState.ns,
        step: (existingState.step || 1) + 1,
        bootstrap: false,
        bootRecv: { dhPubB64: incomingDHB64, ck: nextBootCK, nr: header.n + 1 },
        skipped,
      };

      return {
        plaintext,
        nextState,
        senderPubHex,
        authenticated: true,
        protocol: "X25519-DoubleRatchet-v3",
        dhStep: nextState.step,
        msgNum: header.n,
        outOfOrder: false,
      };
    }

    // Standard Responder bootstrap (no existing state yet)
    if (!existingState) {
      const baseRK = kdfInit(myIdPriv, myIdPub, senderIdPub);
      const dhBoot = x25519.getSharedSecret(myIdPriv, incomingDHPub);
      const { rk: rk1, ck: ckr1 } = kdfRK(baseRK, dhBoot);

      const steppedCK = skipMessageKeys(ckr1, 0, header.n, incomingDHB64, skipped);
      const { mk, ck: nextCKR } = kdfCK(steppedCK);
      const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);

      // Immediately prepare responder's fresh DH ratchet pair for the reply turn
      const responderDHS = generateDH();
      const dh2 = x25519.getSharedSecret(responderDHS.priv, incomingDHPub);
      const { rk: rk2, ck: cks1 } = kdfRK(rk1, dh2);

      const nextState = {
        v: DR_VERSION,
        peerPubHex: senderPubHex,
        rk: rk2,
        dhs: responderDHS,
        dhr: incomingDHPub,
        cks: cks1,
        ckr: nextCKR,
        ns: 0,
        nr: header.n + 1,
        pn: 0,
        step: 2,
        bootstrap: false,
        bootRecv: null,
        seenBootDH: [incomingDHB64],
        skipped,
      };

      return {
        plaintext,
        nextState,
        senderPubHex,
        authenticated: true,
        protocol: "X25519-DoubleRatchet-v3",
        dhStep: nextState.step,
        msgNum: header.n,
        outOfOrder: false,
      };
    }

    // Post-reinstall/recovery resync: allow a brand-new authenticated boot flight (n === 0, unseen dh_pub)
    // while strictly rejecting replay of any previously seen boot dh_pub.
    if (existingState && !existingState.bootstrap && header.n === 0) {
      const seenList = Array.isArray(existingState.seenBootDH) ? existingState.seenBootDH : [];
      if (seenList.includes(incomingDHB64)) {
        throw new Error("Replay of previous bootstrap handshake rejected.");
      }
      const baseRK = kdfInit(myIdPriv, myIdPub, senderIdPub);
      const dhBoot = x25519.getSharedSecret(myIdPriv, incomingDHPub);
      const { rk: rk1, ck: ckr1 } = kdfRK(baseRK, dhBoot);
      const { mk, ck: nextCKR } = kdfCK(ckr1);
      // Must pass static-DH + AAD + GCM tag before replacing existing session state
      const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);

      const responderDHS = generateDH();
      const dh2 = x25519.getSharedSecret(responderDHS.priv, incomingDHPub);
      const { rk: rk2, ck: cks1 } = kdfRK(rk1, dh2);
      const updatedSeen = [...seenList, incomingDHB64].slice(-MAX_SEEN_BOOT_DH);

      const nextState = {
        v: DR_VERSION,
        peerPubHex: senderPubHex,
        rk: rk2,
        dhs: responderDHS,
        dhr: incomingDHPub,
        cks: cks1,
        ckr: nextCKR,
        ns: 0,
        nr: 1,
        pn: 0,
        step: (existingState.step || 1) + 1,
        bootstrap: false,
        bootRecv: null,
        seenBootDH: updatedSeen,
        skipped,
      };

      return {
        plaintext,
        nextState,
        senderPubHex,
        authenticated: true,
        protocol: "X25519-DoubleRatchet-v3",
        dhStep: nextState.step,
        msgNum: header.n,
        outOfOrder: false,
        resynced: true,
      };
    }
  }

  // 3. Ongoing Double Ratchet message (requires existingState)
  if (!existingState) {
    throw new Error("Missing ratchet session state for non-bootstrap message.");
  }

  const state = {
    ...existingState,
    rk: new Uint8Array(existingState.rk),
    dhs: {
      priv: new Uint8Array(existingState.dhs.priv),
      pub: new Uint8Array(existingState.dhs.pub),
    },
    dhr: existingState.dhr ? new Uint8Array(existingState.dhr) : null,
    cks: existingState.cks ? new Uint8Array(existingState.cks) : null,
    ckr: existingState.ckr ? new Uint8Array(existingState.ckr) : null,
    skipped,
  };

  const currentDHRB64 = state.dhr ? bufferToBase64(state.dhr) : "";

  if (incomingDHB64 !== currentDHRB64) {
    // Save skipped keys from the previous receiving chain (if any)
    if (state.ckr && currentDHRB64) {
      skipMessageKeys(state.ckr, state.nr, header.pn, currentDHRB64, state.skipped);
    }

    // DH Ratchet receive step using OUR current dhs.priv and PEER's new dh_pub
    const dhRecv = x25519.getSharedSecret(state.dhs.priv, incomingDHPub);
    const recvDerived = kdfRK(state.rk, dhRecv);
    const steppedCKR = skipMessageKeys(recvDerived.ck, 0, header.n, incomingDHB64, state.skipped);
    const { mk, ck: nextCKR } = kdfCK(steppedCKR);

    // Authenticate & decrypt BEFORE committing new ratchet state
    const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);

    // DH Ratchet send step: rotate OUR ratchet keypair immediately (break-in recovery!)
    const nextDHS = generateDH();
    const dhSend = x25519.getSharedSecret(nextDHS.priv, incomingDHPub);
    const sendDerived = kdfRK(recvDerived.rk, dhSend);

    const nextState = {
      ...state,
      peerPubHex: senderPubHex,
      rk: sendDerived.rk,
      dhs: nextDHS,
      dhr: incomingDHPub,
      cks: sendDerived.ck,
      ckr: nextCKR,
      pn: state.ns,
      ns: 0,
      nr: header.n + 1,
      step: (state.step || 1) + 1,
      bootstrap: false,
      bootRecv: null,
    };

    return {
      plaintext,
      nextState,
      senderPubHex,
      authenticated: true,
      protocol: "X25519-DoubleRatchet-v3",
      dhStep: nextState.step,
      msgNum: header.n,
      outOfOrder: false,
    };
  }

  // Same DH ratchet key as current receiving chain: step symmetric chain key
  if (!state.ckr) {
    throw new Error("Receiving chain is not initialized.");
  }
  if (header.n < state.nr) {
    throw new Error("Replay or duplicate message rejected (message key already consumed).");
  }

  const steppedCKR = skipMessageKeys(state.ckr, state.nr, header.n, incomingDHB64, state.skipped);
  const { mk, ck: nextCKR } = kdfCK(steppedCKR);
  const plaintext = decryptWithMK(mk, parsed.nonce, parsed.ciphertext, header, queueId);

  const nextState = {
    ...state,
    ckr: nextCKR,
    nr: header.n + 1,
  };

  return {
    plaintext,
    nextState,
    senderPubHex,
    authenticated: true,
    protocol: "X25519-DoubleRatchet-v3",
    dhStep: nextState.step,
    msgNum: header.n,
    outOfOrder: false,
  };
}

/**
 * Serializes a ratchet state object into JSON-safe strings for localStorage persistence.
 */
export function serializeRatchetState(state) {
  if (!state) return null;
  const skippedOut = {};
  for (const [k, v] of Object.entries(state.skipped || {})) {
    skippedOut[k] = bufferToBase64(v);
  }
  return {
    v: state.v,
    peerPubHex: state.peerPubHex,
    rk: bufferToBase64(state.rk),
    dhs: {
      priv: bufferToBase64(state.dhs.priv),
      pub: bufferToBase64(state.dhs.pub),
    },
    dhr: state.dhr ? bufferToBase64(state.dhr) : null,
    cks: state.cks ? bufferToBase64(state.cks) : null,
    ckr: state.ckr ? bufferToBase64(state.ckr) : null,
    ns: state.ns,
    nr: state.nr,
    pn: state.pn,
    step: state.step,
    bootstrap: !!state.bootstrap,
    bootRecv: state.bootRecv
      ? {
          dhPubB64: state.bootRecv.dhPubB64,
          ck: bufferToBase64(state.bootRecv.ck),
          nr: state.bootRecv.nr,
        }
      : null,
    seenBootDH: Array.isArray(state.seenBootDH) ? state.seenBootDH.slice(-MAX_SEEN_BOOT_DH) : [],
    skipped: skippedOut,
  };
}

/**
 * Restores a ratchet state object from JSON-safe storage.
 */
export function deserializeRatchetState(raw) {
  if (!raw || !raw.rk || !raw.dhs?.priv || !raw.dhs?.pub) return null;
  const skipped = {};
  for (const [k, v] of Object.entries(raw.skipped || {})) {
    skipped[k] = base64ToBuffer(v);
  }
  return {
    v: raw.v || DR_VERSION,
    peerPubHex: raw.peerPubHex || "",
    rk: base64ToBuffer(raw.rk),
    dhs: {
      priv: base64ToBuffer(raw.dhs.priv),
      pub: base64ToBuffer(raw.dhs.pub),
    },
    dhr: raw.dhr ? base64ToBuffer(raw.dhr) : null,
    cks: raw.cks ? base64ToBuffer(raw.cks) : null,
    ckr: raw.ckr ? base64ToBuffer(raw.ckr) : null,
    ns: Number(raw.ns) || 0,
    nr: Number(raw.nr) || 0,
    pn: Number(raw.pn) || 0,
    step: Number(raw.step) || 1,
    bootstrap: !!raw.bootstrap,
    bootRecv: raw.bootRecv
      ? {
          dhPubB64: raw.bootRecv.dhPubB64,
          ck: base64ToBuffer(raw.bootRecv.ck),
          nr: Number(raw.bootRecv.nr) || 0,
        }
      : null,
    seenBootDH: Array.isArray(raw.seenBootDH) ? raw.seenBootDH.slice(-MAX_SEEN_BOOT_DH) : [],
    skipped,
  };
}

function deriveStorageKey(privateKeyInput) {
  const sk = toKey32(privateKeyInput, "identity private key");
  return hkdf(sha256, sk, undefined, DR_STORE_INFO, 32);
}

/**
 * Encrypts the serialized ratchet session map for at-rest storage in localStorage
 * using HKDF-SHA256(identityPrivateKey) + AES-256-GCM.
 */
export function encryptRatchetMapAtRest(ratchetMapObj, privateKeyInput) {
  const storageKey = deriveStorageKey(privateKeyInput);
  const nonce = new Uint8Array(12);
  fillRandomBytes(nonce);
  const plainBytes = new TextEncoder().encode(JSON.stringify(ratchetMapObj || {}));
  const ct = gcm(storageKey, nonce).encrypt(plainBytes);
  return JSON.stringify({
    enc: "v1-aes256gcm",
    nonce: bufferToBase64(nonce),
    ct: bufferToBase64(ct),
  });
}

/**
 * Decrypts the encrypted ratchet session map from localStorage.
 * Returns {} if empty; migrates legacy plaintext JSON if encountered; throws on wrong key / tamper.
 */
export function decryptRatchetMapAtRest(storedStr, privateKeyInput) {
  if (!storedStr) return {};
  const parsed = JSON.parse(storedStr);
  if (parsed && parsed.enc === "v1-aes256gcm" && parsed.nonce && parsed.ct) {
    const storageKey = deriveStorageKey(privateKeyInput);
    const nonce = base64ToBuffer(parsed.nonce);
    const ct = base64ToBuffer(parsed.ct);
    const plainBytes = gcm(storageKey, nonce).decrypt(ct);
    return JSON.parse(new TextDecoder().decode(plainBytes));
  }
  // Legacy unencrypted map migration support
  if (parsed && typeof parsed === "object" && !parsed.enc) {
    return parsed;
  }
  throw new Error("Unrecognized encrypted ratchet storage format.");
}

/**
 * Returns a UI-safe summary of a ratchet session (never exposes raw secret keys).
 */
export function getRatchetSummary(state) {
  if (!state) {
    return {
      protocol: "Not initialized",
      step: 0,
      ns: 0,
      nr: 0,
      skippedCount: 0,
      rootKey: "Pending first message",
      forwardSecrecy: false,
    };
  }
  return {
    protocol: "X25519-DoubleRatchet-v3",
    step: state.step || 1,
    ns: state.ns || 0,
    nr: state.nr || 0,
    skippedCount: Object.keys(state.skipped || {}).length,
    rootKey: "0x" + bufferToHex(sha256(state.rk)).slice(0, 16) + "...",
    forwardSecrecy: !state.bootstrap,
  };
}

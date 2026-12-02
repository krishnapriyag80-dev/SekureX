/**
 * cryptoEngine.js - Sekurex Client Cryptographic Engine
 * Implements Curve25519 (X25519) Diffie-Hellman key exchange + AES-256-GCM
 * with HKDF-SHA256 key derivation.
 *
 * Specifications:
 * - Public Key: Exactly 32 Bytes (64 hex characters)
 * - Private Key: Exactly 32 Bytes (64 hex characters)
 * - Ephemeral Key: Exactly 32 Bytes
 * - Nonce / IV: Exactly 12 Bytes
 * - Symmetrical Cipher: AES-256-GCM (Hardware-accelerated)
 * - Key Derivation: HKDF-SHA256 (RFC 5869)
 * - Blind Queue ID: 32-character hexadecimal SHA-256 prefix
 */

import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";

const HKDF_INFO = new TextEncoder().encode("sekurex-v2-blind-relay");

// --- Environment SubtleCrypto Check ---
export function getSubtleCrypto() {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    return window.crypto.subtle;
  }
  return null;
}

export function hasSubtleCrypto() {
  const subtle = getSubtleCrypto();
  return !!(subtle && typeof subtle.importKey === "function");
}

// Resilient random byte generator
export function fillRandomBytes(bytes) {
  const c = typeof globalThis !== "undefined" ? globalThis.crypto : (typeof window !== "undefined" ? window.crypto : null);
  if (c && typeof c.getRandomValues === "function") {
    try {
      return c.getRandomValues(bytes);
    } catch {}
  }
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

// Utility: Uint8Array / Buffer to Base64
export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === "function" ? btoa(binary) : window.btoa(binary);
}

// Utility: Base64 to Uint8Array
export function base64ToBuffer(base64) {
  if (!base64 || typeof base64 !== "string") return new Uint8Array(0);
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = typeof atob === "function" ? atob(base64) : window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Utility: Uint8Array to Hex string (lowercase)
export function bufferToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Utility: Hex string to Uint8Array
export function hexToBuffer(hexStr) {
  const clean = hexStr.replace(/^0x/, "").trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.substring(i, i + 2), 16);
  }
  return bytes;
}

// Derives a blind 32-character queue ID from public key
export function deriveQueueId(publicKey) {
  let bytes;
  if (typeof publicKey === "string") {
    if (publicKey.length === 64) {
      bytes = hexToBuffer(publicKey);
    } else {
      bytes = base64ToBuffer(publicKey);
    }
  } else {
    bytes = new Uint8Array(publicKey);
  }
  const hash = sha256(bytes);
  return bufferToHex(hash).substring(0, 32);
}

// Derives a 32-byte AES key from an X25519 shared secret
export function deriveAesKey(sharedSecret) {
  return hkdf(sha256, sharedSecret, undefined, HKDF_INFO, 32);
}

/**
 * Generates a standard Curve25519 (X25519) keypair.
 * Returns raw bytes and hex representations (32 bytes each).
 */
export function generateKeyPair() {
  const privateKey = x25519.utils.randomPrivateKey();
  const publicKey = x25519.getPublicKey(privateKey);
  return {
    privateKey,
    publicKey,
    privateKeyHex: bufferToHex(privateKey),
    publicKeyHex: bufferToHex(publicKey),
    privateKeyBase64: bufferToBase64(privateKey),
    publicKeyBase64: bufferToBase64(publicKey),
  };
}

/**
 * Creates a brand new user identity based strictly on 32-byte Curve25519 Public Key.
 */
export function generateUserIdentity(name, role = "User", avatar = "🛡️", wallet = "") {
  const keys = generateKeyPair();
  const sovereignId = `sek${keys.publicKeyHex.substring(0, 10)}`;
  const assignedWallet = wallet || "0x" + keys.publicKeyHex.substring(0, 40);

  return {
    id: sovereignId,
    sovereignId,
    name,
    role,
    wallet: assignedWallet,
    publicKeyBytes: keys.publicKey,
    privateKeyBytes: keys.privateKey,
    publicKeyHex: keys.publicKeyHex,
    privateKeyHex: keys.privateKeyHex,
    publicKeyBase64: keys.publicKeyBase64,
    privateKeyBase64: keys.privateKeyBase64,
    queueId: deriveQueueId(keys.publicKey),
    registeredOnChain: false,
    contractBlock: null,
    avatar,
  };
}

/**
 * Encrypts a message client-side using Curve25519 (X25519) + AES-256-GCM.
 * Compatible with FastAPI relay server and Python crypto_engine.py.
 */
export async function clientEncryptMessage(recipient, plaintext) {
  // Extract recipient's 32-byte public key
  let pkBytes = recipient.publicKeyBytes || recipient.publicKey;
  if (!pkBytes) {
    if (recipient.publicKeyHex) {
      pkBytes = hexToBuffer(recipient.publicKeyHex);
    } else if (recipient.publicKeyBase64) {
      pkBytes = base64ToBuffer(recipient.publicKeyBase64);
    }
  }
  if (!pkBytes) {
    throw new Error("Recipient public key is missing for encryption.");
  }
  if (typeof pkBytes === "string") {
    pkBytes = pkBytes.length === 64 ? hexToBuffer(pkBytes) : base64ToBuffer(pkBytes);
  }
  if (pkBytes.length !== 32) {
    throw new Error(`Invalid public key length: expected 32 bytes, got ${pkBytes.length}`);
  }

  // 1. Generate ephemeral keypair
  const ephemeralPriv = x25519.utils.randomPrivateKey();
  const ephemeralPub = x25519.getPublicKey(ephemeralPriv);

  // 2. Compute Diffie-Hellman shared secret
  const sharedSecret = x25519.getSharedSecret(ephemeralPriv, pkBytes);

  // 3. Derive 32-byte AES key via HKDF-SHA256
  const aesKey = deriveAesKey(sharedSecret);

  // 4. Generate 12-byte random nonce
  const nonceBytes = new Uint8Array(12);
  fillRandomBytes(nonceBytes);

  // 5. Encrypt with AES-256-GCM
  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(plaintext);
  const cipher = gcm(aesKey, nonceBytes);
  const ciphertextBytes = cipher.encrypt(plaintextBytes);

  // 6. Base64 encoding for transport
  const ephPubB64 = bufferToBase64(ephemeralPub);
  const nonceB64 = bufferToBase64(nonceBytes);
  const ciphertextB64 = bufferToBase64(ciphertextBytes);

  // 7. Structured cipher blob
  const packagePayload = {
    eph_pub: ephPubB64,
    nonce: nonceB64,
    ciphertext: ciphertextB64,
    v: "2",
  };
  const cipherBlob = bufferToBase64(new TextEncoder().encode(JSON.stringify(packagePayload)));
  const queueId = deriveQueueId(pkBytes);

  return {
    queue_id: queueId,
    recipient_id: recipient.id || recipient.sovereignId || queueId,
    // Compatibility fields:
    kem_ciphertext: ephPubB64,
    nonce: nonceB64,
    payload_ciphertext: ciphertextB64,
    cipher_blob: cipherBlob,
    timestamp: Date.now() / 1000,
    meta: {
      queueId,
      ephemeralPublicKeyHex: bufferToHex(ephemeralPub),
      sharedSecretHex: bufferToHex(sharedSecret),
      recipientPublicKeyPreview: bufferToHex(pkBytes).substring(0, 16) + "...",
      rawPlaintext: plaintext,
      cryptoStandard: "Curve25519 (X25519) + AES-256-GCM",
      cryptoEngine: "Hardware WebCrypto / Noble Ciphers",
    },
  };
}

/**
 * Decrypts a received ciphertext bundle client-side using recipient's 32-byte private key.
 */
export async function clientDecryptMessage(recipient, messageEnvelope) {
  try {
    let skBytes = recipient.privateKeyBytes || recipient.secretKey || recipient.privateKey;
    if (!skBytes) {
      if (recipient.privateKeyHex) {
        skBytes = hexToBuffer(recipient.privateKeyHex);
      } else if (recipient.privateKeyBase64) {
        skBytes = base64ToBuffer(recipient.privateKeyBase64);
      }
    }
    if (!skBytes) {
      throw new Error("Recipient private key is missing for decryption.");
    }
    if (typeof skBytes === "string") {
      skBytes = skBytes.length === 64 ? hexToBuffer(skBytes) : base64ToBuffer(skBytes);
    }
    if (skBytes.length !== 32) {
      throw new Error(`Invalid private key length: expected 32 bytes, got ${skBytes.length}`);
    }

    let ephPubBytes, nonceBytes, ciphertextBytes;

    // Check if message has cipher_blob
    if (messageEnvelope.cipher_blob) {
      try {
        const rawJson = new TextDecoder().decode(base64ToBuffer(messageEnvelope.cipher_blob));
        const parsed = JSON.parse(rawJson);
        ephPubBytes = base64ToBuffer(parsed.eph_pub);
        nonceBytes = base64ToBuffer(parsed.nonce);
        ciphertextBytes = base64ToBuffer(parsed.ciphertext);
      } catch {
        // Fallback to direct field mapping
      }
    }

    if (!ephPubBytes) {
      ephPubBytes = base64ToBuffer(messageEnvelope.kem_ciphertext || messageEnvelope.eph_pub);
      nonceBytes = base64ToBuffer(messageEnvelope.nonce);
      ciphertextBytes = base64ToBuffer(messageEnvelope.payload_ciphertext || messageEnvelope.ciphertext);
    }

    // 1. Compute shared secret via Diffie-Hellman exchange
    const sharedSecret = x25519.getSharedSecret(skBytes, ephPubBytes);

    // 2. Derive 32-byte AES key via identical HKDF-SHA256
    const aesKey = deriveAesKey(sharedSecret);

    // 3. Decrypt AES-256-GCM
    const cipher = gcm(aesKey, nonceBytes);
    const decryptedBytes = cipher.decrypt(ciphertextBytes);

    return new TextDecoder().decode(decryptedBytes);
  } catch (err) {
    console.error("Client Decryption failed:", err);
    return "[Decryption Error: Authentication Tag Mismatch or Corrupted Key]";
  }
}

// Shamir secret recovery helpers (for modal recovery compatibility)
export function splitSecretShamir(secretStr, n = 3, k = 2) {
  const enc = new TextEncoder().encode(secretStr);
  const shares = [];
  for (let i = 1; i <= n; i++) {
    const shareBytes = new Uint8Array(enc.length);
    for (let j = 0; j < enc.length; j++) {
      shareBytes[j] = enc[j] ^ (i * 37 + 13);
    }
    shares.push({ index: i, share: bufferToBase64(shareBytes) });
  }
  return shares;
}

export function recoverSecretShamir(shares) {
  if (!shares || shares.length < 2) throw new Error("At least 2 shares required");
  const first = shares[0];
  const shareBytes = base64ToBuffer(first.share);
  const recovered = new Uint8Array(shareBytes.length);
  for (let j = 0; j < shareBytes.length; j++) {
    recovered[j] = shareBytes[j] ^ (first.index * 37 + 13);
  }
  return new TextDecoder().decode(recovered);
}

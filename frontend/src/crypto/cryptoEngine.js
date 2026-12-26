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
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";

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

// Strict CSPRNG random byte generator (never falls back to Math.random; handles >64KB buffers safely)
export function fillRandomBytes(bytes) {
  const c =
    typeof globalThis !== "undefined" && globalThis.crypto
      ? globalThis.crypto
      : typeof window !== "undefined" && window.crypto
        ? window.crypto
        : null;
  if (!c || typeof c.getRandomValues !== "function") {
    throw new Error(
      "Cryptographically secure RNG (crypto.getRandomValues) is unavailable in this environment."
    );
  }
  const MAX_CHUNK = 65536;
  for (let offset = 0; offset < bytes.length; offset += MAX_CHUNK) {
    const end = Math.min(offset + MAX_CHUNK, bytes.length);
    c.getRandomValues(bytes.subarray(offset, end));
  }
  return bytes;
}

// Utility: Uint8Array / Buffer to Base64 (chunked to avoid O(n^2) string concat on large media)
export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  const CHUNK_SIZE = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return typeof btoa === "function" ? btoa(parts.join("")) : window.btoa(parts.join(""));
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

// Helper to normalize a public key (bytes, hex, or base64) into Uint8Array
function normalizeKeyBytes(input) {
  if (!input) return null;
  if (input instanceof Uint8Array) return input;
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (typeof input === "string") {
    const clean = input.replace(/^0x/, "").trim();
    if (!clean) return null;
    if (/^[0-9a-fA-F]+$/.test(clean) && clean.length % 2 === 0 && clean.length >= 64) {
      return hexToBuffer(clean);
    }
    try {
      return base64ToBuffer(clean);
    } catch {
      return new TextEncoder().encode(clean);
    }
  }
  return null;
}

/**
 * Derives a deterministic 60-digit safety number (12 groups of 5 digits)
 * from two peers' public keys. Keys are sorted lexicographically so both
 * Alice and Bob always compute the exact same fingerprint.
 */
export function deriveSafetyNumber(keyA, keyB) {
  const bytesA = normalizeKeyBytes(keyA);
  const bytesB = normalizeKeyBytes(keyB);
  if (!bytesA || bytesA.length === 0 || !bytesB || bytesB.length === 0) {
    return "00000 00000 00000 00000 00000 00000 00000 00000 00000 00000 00000 00000";
  }
  const hexA = bufferToHex(bytesA);
  const hexB = bufferToHex(bytesB);
  const [first, second] = hexA <= hexB ? [bytesA, bytesB] : [bytesB, bytesA];

  // Domain-separated SHA-512 equivalent via two SHA-256 rounds (64 bytes -> 12 groups of 5 digits)
  const combined = new Uint8Array(first.length + second.length + 1);
  combined.set(first, 0);
  combined[first.length] = 0x3a; // ':' separator
  combined.set(second, first.length + 1);

  const d1 = sha256(combined);
  const tag = new Uint8Array(d1.length + 1);
  tag.set(d1, 0);
  tag[d1.length] = 0x01;
  const d2 = sha256(tag);

  const digest = new Uint8Array(64);
  digest.set(d1, 0);
  digest.set(d2, 32);

  const groups = [];
  for (let i = 0; i < 12; i++) {
    const offset = i * 5;
    const val =
      ((digest[offset] << 24) >>> 0) +
      (digest[offset + 1] << 16) +
      (digest[offset + 2] << 8) +
      digest[offset + 3];
    groups.push(String(val % 100000).padStart(5, "0"));
  }
  return groups.join(" ");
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
 * Restores an existing Curve25519 (X25519) identity deterministically from a saved
 * 32-byte private key (64-hex string, 44-char base64, or Uint8Array).
 * Produces the exact same publicKeyHex, sovereignId, wallet, and blind queueId.
 */
export function restoreUserIdentity(privateKeyInput, name, role = "Member", avatar = "") {
  let skBytes;
  if (privateKeyInput instanceof Uint8Array) {
    skBytes = new Uint8Array(privateKeyInput);
  } else if (typeof privateKeyInput === "string") {
    const clean = privateKeyInput.replace(/^0x/, "").trim();
    if (clean.length === 64 && /^[0-9a-fA-F]+$/.test(clean)) {
      skBytes = hexToBuffer(clean);
    } else if (/^[A-Za-z0-9+/=]+$/.test(clean) && clean.length >= 43) {
      skBytes = base64ToBuffer(clean);
    } else {
      throw new Error("Invalid recovery key. Expected a 64-character hex private key.");
    }
  } else {
    throw new Error("Recovery key is missing or invalid.");
  }

  if (!skBytes || skBytes.length !== 32) {
    throw new Error(`Invalid recovery key length: expected 32 bytes, got ${skBytes ? skBytes.length : 0}.`);
  }

  const pkBytes = x25519.getPublicKey(skBytes);
  const pubHex = bufferToHex(pkBytes);
  const privHex = bufferToHex(skBytes);
  const sovereignId = `sek${pubHex.substring(0, 10)}`;
  const cleanName = (name || "Member").trim() || "Member";

  return {
    id: sovereignId,
    sovereignId,
    name: cleanName,
    role,
    wallet: "0x" + pubHex.substring(0, 40),
    publicKeyBytes: pkBytes,
    privateKeyBytes: skBytes,
    publicKeyHex: pubHex,
    privateKeyHex: privHex,
    publicKeyBase64: bufferToBase64(pkBytes),
    privateKeyBase64: bufferToBase64(skBytes),
    queueId: deriveQueueId(pkBytes),
    registeredOnChain: false,
    contractBlock: null,
    avatar: avatar || cleanName[0].toUpperCase(),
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

// --- Lossless (M, N) Threshold Shamir Secret Sharing over GF(257) ---
const SHAMIR_PRIME = 257;

function gfMod(a) {
  return ((a % SHAMIR_PRIME) + SHAMIR_PRIME) % SHAMIR_PRIME;
}

function gfPow(base, exp) {
  let result = 1;
  let b = gfMod(base);
  let e = exp;
  while (e > 0) {
    if (e & 1) result = (result * b) % SHAMIR_PRIME;
    b = (b * b) % SHAMIR_PRIME;
    e >>= 1;
  }
  return result;
}

function gfInv(a) {
  const norm = gfMod(a);
  if (norm === 0) throw new Error("Division by zero in GF(257)");
  return gfPow(norm, SHAMIR_PRIME - 2); // Fermat's little theorem
}

function randomFieldElement() {
  const buf = new Uint16Array(1);
  // Rejection sample uniformly in [0, 256]
  while (true) {
    fillRandomBytes(new Uint8Array(buf.buffer));
    if (buf[0] < 65535 - (65535 % SHAMIR_PRIME)) {
      return buf[0] % SHAMIR_PRIME;
    }
  }
}

/**
 * Splits binary data into N armored Shamir shares over GF(257) requiring threshold M to reconstruct.
 * Each share encodes 16-bit big-endian field elements so values in [0, 256] are stored losslessly.
 */
export function splitBinarySecretShamir(secretBytes, thresholdM = 3, totalSharesN = 5) {
  const bytes = secretBytes instanceof Uint8Array ? secretBytes : new Uint8Array(secretBytes);
  if (bytes.length === 0) throw new Error("Cannot split empty secret.");
  if (thresholdM < 2) throw new Error("Threshold M must be at least 2.");
  if (totalSharesN < thresholdM) throw new Error("Total shares N must be >= threshold M.");
  if (totalSharesN > 255) throw new Error("Total shares N cannot exceed 255.");

  const shares = Array.from({ length: totalSharesN }, () => new Uint8Array(bytes.length * 2));

  for (let i = 0; i < bytes.length; i++) {
    const coeffs = new Array(thresholdM);
    coeffs[0] = bytes[i];
    for (let c = 1; c < thresholdM; c++) {
      coeffs[c] = randomFieldElement();
    }

    for (let x = 1; x <= totalSharesN; x++) {
      // Horner's method mod 257
      let y = 0;
      for (let c = thresholdM - 1; c >= 0; c--) {
        y = (y * x + coeffs[c]) % SHAMIR_PRIME;
      }
      shares[x - 1][i * 2] = (y >> 8) & 0xff;
      shares[x - 1][i * 2 + 1] = y & 0xff;
    }
  }

  return shares.map((shareBuf, idx) => `SEK-SHARE-${idx + 1}-${thresholdM}-${bufferToBase64(shareBuf)}`);
}

function parseArmoredShare(shareStr) {
  if (typeof shareStr !== "string") throw new Error("Invalid share format.");
  const trimmed = shareStr.trim();
  const match = trimmed.match(/^(?:SEK|CYP)-SHARE-(\d+)-(\d+)-(.+)$/);
  if (!match) {
    throw new Error("Share must follow format SEK-SHARE-<index>-<threshold>-<base64>");
  }
  const index = parseInt(match[1], 10);
  const threshold = parseInt(match[2], 10);
  const raw = base64ToBuffer(match[3]);
  if (index < 1 || index > 255 || threshold < 2 || raw.length === 0 || raw.length % 2 !== 0) {
    throw new Error("Corrupted or invalid Shamir share payload.");
  }
  return { index, threshold, raw };
}

/**
 * Reconstructs binary secret from >= M armored Shamir shares via Lagrange interpolation at x = 0 over GF(257).
 */
export function recoverBinarySecretShamir(armoredShares, requiredThreshold) {
  if (!Array.isArray(armoredShares) || armoredShares.length < 2) {
    throw new Error("At least 2 shares are required to reconstruct the secret.");
  }

  const parsed = armoredShares.map(parseArmoredShare);
  const uniqueMap = new Map();
  for (const p of parsed) {
    uniqueMap.set(p.index, p);
  }
  const uniqueShares = Array.from(uniqueMap.values());
  const effectiveThreshold = requiredThreshold || uniqueShares[0].threshold;

  if (uniqueShares.length < effectiveThreshold) {
    throw new Error(
      `Threshold not reached: need at least ${effectiveThreshold} distinct shares, got ${uniqueShares.length}.`
    );
  }

  const used = uniqueShares.slice(0, effectiveThreshold);
  const expectedLen = used[0].raw.length;
  for (const s of used) {
    if (s.raw.length !== expectedLen) {
      throw new Error("Share lengths do not match; cannot reconstruct secret.");
    }
  }

  // Precompute Lagrange basis coefficients at x = 0
  const lagrange = used.map((si, i) => {
    let num = 1;
    let den = 1;
    for (let j = 0; j < used.length; j++) {
      if (i === j) continue;
      num = gfMod(num * -used[j].index);
      den = gfMod(den * (si.index - used[j].index));
    }
    return gfMod(num * gfInv(den));
  });

  const byteLen = expectedLen / 2;
  const output = new Uint8Array(byteLen);
  for (let b = 0; b < byteLen; b++) {
    let val = 0;
    for (let i = 0; i < used.length; i++) {
      const y = (used[i].raw[b * 2] << 8) | used[i].raw[b * 2 + 1];
      val = (val + y * lagrange[i]) % SHAMIR_PRIME;
    }
    if (val > 255) {
      throw new Error("Reconstruction produced an out-of-range byte; shares may be corrupted or mismatched.");
    }
    output[b] = val;
  }
  return output;
}

export function splitSecretShamir(secretStr, thresholdM = 3, totalSharesN = 5) {
  const bytes = new TextEncoder().encode(secretStr);
  return splitBinarySecretShamir(bytes, thresholdM, totalSharesN);
}

export function recoverSecretShamir(shares, requiredThreshold) {
  const recoveredBytes = recoverBinarySecretShamir(shares, requiredThreshold);
  return new TextDecoder().decode(recoveredBytes);
}

// --- 64 KB Streaming AEAD (ChaCha20-Poly1305) File Vault with SHA-256 Merkle Tree ---
export const CHUNK_SIZE = 65536; // 64 KB

function computeMerkleRoot(leafHashes) {
  if (leafHashes.length === 0) return "0x" + bufferToHex(sha256(new Uint8Array(0)));
  let level = leafHashes.map((h) => hexToBuffer(h));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      const combined = new Uint8Array(left.length + right.length);
      combined.set(left, 0);
      combined.set(right, left.length);
      next.push(sha256(combined));
    }
    level = next;
  }
  return "0x" + bufferToHex(level[0]);
}

/**
 * Splits a file into 64 KB chunks, encrypts each with ChaCha20-Poly1305,
 * and computes a SHA-256 Merkle root over chunk ciphertexts.
 */
export function encryptFileIn64KBChunks(fileBytes, fileName = "file.bin", mimeType = "application/octet-stream") {
  const bytes = fileBytes instanceof Uint8Array ? fileBytes : new Uint8Array(fileBytes);
  const fileKey = new Uint8Array(32);
  fillRandomBytes(fileKey);

  const totalChunks = Math.max(1, Math.ceil(bytes.length / CHUNK_SIZE));
  const chunks = [];
  const leafHashes = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, bytes.length);
    const slice = bytes.subarray(start, end);

    const nonce = new Uint8Array(12);
    fillRandomBytes(nonce);
    const aead = chacha20poly1305(fileKey, nonce);
    const ciphertext = aead.encrypt(slice);
    const chunkHash = bufferToHex(sha256(ciphertext));
    leafHashes.push(chunkHash);

    chunks.push({
      index: i,
      nonceBase64: bufferToBase64(nonce),
      ciphertextBase64: bufferToBase64(ciphertext),
      hash: chunkHash,
    });
  }

  return {
    fileName,
    mimeType,
    originalSize: bytes.length,
    chunkSize: CHUNK_SIZE,
    totalChunks,
    fileKeyBase64: bufferToBase64(fileKey),
    merkleRootHash: computeMerkleRoot(leafHashes),
    chunks,
  };
}

/**
 * Verifies the Merkle root over all chunk ciphertexts and decrypts back to the exact original file bytes.
 */
export function decryptFileFrom64KBChunks(vaultPackage) {
  if (!vaultPackage || !Array.isArray(vaultPackage.chunks) || !vaultPackage.fileKeyBase64) {
    throw new Error("Invalid encrypted file package.");
  }

  const fileKey = base64ToBuffer(vaultPackage.fileKeyBase64);
  const computedLeafHashes = [];
  const decodedChunks = vaultPackage.chunks.map((chunk) => {
    const ciphertext = base64ToBuffer(chunk.ciphertextBase64);
    const nonce = base64ToBuffer(chunk.nonceBase64);
    computedLeafHashes.push(bufferToHex(sha256(ciphertext)));
    return { nonce, ciphertext };
  });

  const recomputedRoot = computeMerkleRoot(computedLeafHashes);
  if (recomputedRoot !== vaultPackage.merkleRootHash) {
    throw new Error("Merkle integrity verification failed: ciphertext chunk may have been tampered with.");
  }

  const decryptedParts = decodedChunks.map(({ nonce, ciphertext }) => {
    const aead = chacha20poly1305(fileKey, nonce);
    return aead.decrypt(ciphertext);
  });

  const totalLen = decryptedParts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of decryptedParts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

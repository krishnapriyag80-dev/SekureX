# SekureX: Decentralized Zero-Knowledge Blind Messenger

SekureX is a private, zero-knowledge decentralized messenger engineered on **Curve25519 (X25519) + AES-256-GCM** authenticated encryption with client-side **blind queues** and **burn-on-fetch** ephemeral relays.

---

## Key Architectural Principles

1. **Zero Plaintext on Server:** Only opaque encrypted ciphertext blobs and blind queue hashes are transmitted and buffered.
2. **Zero Identity on Server:** The server has no phonebook, no username registry, and no user accounts. Identity is strictly the client\'s 32-byte Public Key.
3. **Burn-on-Fetch (Zero Persistence):** As soon as an envelope is retrieved by a recipient via WebSocket or HTTP, it is immediately deleted from SQLite. Uncollected messages are wiped after a 24-hour TTL.
4. **Configurable Relay Pool:** The client uses a Relay Pool ([relayPool.js](frontend/src/services/relayPool.js)) with automatic failover across configured nodes. By default it targets the primary Render relay (`https://sekurex.onrender.com`); additional nodes can be added via `VITE_RELAY_POOL` (comma-separated) or the Network Switcher UI.
5. **Zero Corporate Tunnels:** Direct WebSocket and HTTPS endpoints with zero Cloudflare tunnel dependencies.
6. **Sub-Second Optical Pairing:** 32-byte public keys generate low-density QR codes for fast smartphone camera scanning.
7. **Deterministic Safety Numbers:** Both peers compute an identical 60-digit SHA-256 fingerprint from their sorted 32-byte public keys.

> **Free-Tier Hosting Note:** On Render's free tier, the SQLite database (`sekurex_relay.db`) is ephemeral (redeploys or restarts clear uncollected offline messages) and idle instances spin down (~30–50s cold start). Set `SEKUREX_DB_PATH` to a mounted persistent disk path if deploying on a paid tier.

---

## Cryptographic Specification

- **Asymmetric Agreement:** Curve25519 (X25519) Diffie-Hellman Key Exchange (32-byte keys / 64 hex chars)
- **Key Derivation:** HKDF-SHA256 (RFC 5869) with domain separation
- **Symmetric Cipher:** AES-256-GCM with 96-bit (12-byte) single-use nonces and 16-byte authentication tags
- **Blind Queue Hash:** SHA-256 prefix (32 hex characters) derived out-of-band by the recipient

---

## Quick Start

### 1. Launch the Relay Node & Web Client
Simply double-click:
```bat
START_HERE.bat
```
This automatically boots:
- Ephemeral Blind Relay Server on `http://localhost:8000`
- Web Messenger UI on `http://localhost:5173`

### 2. Launch the Desktop Enclave
```bat
start_desktop.bat
```

### 3. Run Automated Tests
```bash
# Python Backend + SQLite Burn-on-Fetch Test
python test_relay.py

# Cryptographic Interop Test
cd frontend && npm run test:crypto
```

---

## Privacy Controls

- **1-Tap Panic Wipe:** Destroys all local message history, cached private keys, and session cache with zero disk recovery possible.
- **Disappearing Messages Timer:** Local countdown timer options (`15s`, `1m`, `1h`, `24h`, and `Burn-after-Reading`).
- **Encrypted Local Vault:** Client database encrypted at rest using PBKDF2 + AES-GCM master password derivation.

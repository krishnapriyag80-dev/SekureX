# Project: SekureX (Decentralized Zero-Knowledge Blind Messenger)

## 1. Architectural Directives
- **Cryptography:** Standard Curve25519 (X25519) Diffie-Hellman + AES-256-GCM authenticated encryption (HKDF-SHA256 key derivation).
- **Public Key Specification:** Exactly 32 bytes (64 hexadecimal characters). Compact, low-density QR representation scanning in < 0.1s on any mobile camera.
- **Relay Architecture:** Configurable Multi-Node Blind Relay Pool (`relayPool.js`) with automatic failover (defaults to the primary Render relay node; extra nodes configured via `VITE_RELAY_POOL` or the Network Switcher UI).
- **Backend Relay:** Python FastAPI + Uvicorn + SQLite ephemeral blind mailboxes (`relay_server.py` & `database.py`, configurable via `SEKUREX_DB_PATH`). Note: Render free-tier disk is ephemeral and has ~30–50s cold starts after idling.
- **Database Schema (Strictly 4 Columns):**
  - `queue_id` (TEXT, Indexed): 32-character hexadecimal blind hash derived by clients.
  - `cipher_blob` (TEXT): Base64-encoded encrypted envelope.
  - `created_at` (INTEGER): Epoch timestamp in seconds.
  - `ttl_seconds` (INTEGER): Default 86400 (24 hours).
- **Inviolable Core Principles:**
  1. **Zero Plaintext on Server:** Server processes strictly opaque encrypted blobs; no message plaintext is ever seen or decrypted.
  2. **Zero Identity on Server:** The server has zero concept of accounts, usernames, phone numbers, or passwords.
  3. **Zero IP Logging:** Origin network metadata is never accepted or persisted in storage.
  4. **Burn-on-Fetch:** Envelopes are atomically and permanently purged from server disk immediately upon retrieval (`DELETE FROM messages WHERE queue_id = ?`).
  5. **Out-of-Band Identity:** Identity is strictly the user\'s 32-byte Public Key. Pairing happens directly via camera QR scan or copy-paste, completely eliminating central phonebooks.
  6. **Zero Corporate Tunnels:** Direct WebSocket and HTTPS connections to relay nodes; zero reliance on Cloudflare tunnels or third-party wrappers.

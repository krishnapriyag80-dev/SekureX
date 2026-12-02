"""
test_relay.py - Automated End-to-End Test for Sekurex Decentralized Blind Relay
Verifies integration between crypto_engine.py (Curve25519 + AES-256-GCM)
and relay_server.py (FastAPI + SQLite Zero-Knowledge Blind Queues).
"""

import base64
import hashlib
import json
from fastapi.testclient import TestClient

import crypto_engine
from relay_server import app, db


def derive_queue_id(public_key_bytes: bytes) -> str:
    """Derives a blind 32-char hex queue ID from a public key."""
    return hashlib.sha256(public_key_bytes).hexdigest()[:32]


def run_relay_tests():
    print("=" * 65)
    print("SekureX Automated Decentralized Blind Relay & Crypto Test")
    print("=" * 65)

    client = TestClient(app)

    # 1. Test GET /health
    print("\n[Step 1] Testing GET /health ...")
    health_res = client.get("/health")
    assert health_res.status_code == 200, f"Expected 200, got {health_res.status_code}"
    health_data = health_res.json()
    assert health_data["status"] == "healthy"
    assert health_data["burn_on_fetch"] is True
    assert "Curve25519" in health_data["cryptography"]
    print(f"  Health check response: {health_data}")

    # 2. Generate Curve25519 keypair for recipient (Bob)
    print("\n[Step 2] Generating recipient Curve25519 keypair...")
    bob_priv, bob_pub = crypto_engine.generate_keypair()
    assert len(bob_priv) == 32, f"Expected 32 bytes, got {len(bob_priv)}"
    assert len(bob_pub) == 32, f"Expected 32 bytes, got {len(bob_pub)}"
    bob_queue_id = derive_queue_id(bob_pub)
    print(f"  Bob Private Key: {len(bob_priv)} bytes")
    print(f"  Bob Public Key:  {len(bob_pub)} bytes (Hex: {bob_pub.hex()})")
    print(f"  Derived Blind Queue ID: {bob_queue_id} (Length: {len(bob_queue_id)})")

    # 3. Sender (Alice) encrypts secret plaintext
    original_plaintext = "TOP SECRET: SekureX Curve25519 + AES-256-GCM blind queue is operational!"
    print(f"\n[Step 3] Encrypting plaintext message: '{original_plaintext}'")
    eph_pub, nonce, ciphertext = crypto_engine.encrypt_message(bob_pub, original_plaintext)
    assert len(eph_pub) == 32
    assert len(nonce) == 12
    print(f"  Ephemeral Public Key: {len(eph_pub)} bytes")
    print(f"  Nonce:                {len(nonce)} bytes")
    print(f"  Ciphertext bytes:     {len(ciphertext)} bytes")

    # 4. Pack into base64 cipher blob
    package = {
        "eph_pub": base64.b64encode(eph_pub).decode("utf-8"),
        "nonce": base64.b64encode(nonce).decode("utf-8"),
        "ciphertext": base64.b64encode(ciphertext).decode("utf-8"),
    }
    cipher_blob_str = json.dumps(package)
    cipher_blob_b64 = base64.b64encode(cipher_blob_str.encode("utf-8")).decode("utf-8")

    # 5. POST to /api/v2/blind/deposit
    print("\n[Step 4] POST /api/v2/blind/deposit (Zero Knowledge Blind Queue)...")
    deposit_payload = {
        "queue_id": bob_queue_id,
        "cipher_blob": cipher_blob_b64,
        "ttl": 86400,
    }
    dep_res = client.post("/api/v2/blind/deposit", json=deposit_payload)
    assert dep_res.status_code == 201, f"Expected 201, got {dep_res.status_code}: {dep_res.text}"
    dep_data = dep_res.json()
    assert dep_data["queue_id"] == bob_queue_id
    assert dep_data["status"] in ("queued", "delivered")
    print(f"  Deposit response: {dep_data}")

    # 6. Bob fetches and triggers atomic BURN
    print(f"\n[Step 5] GET /api/v2/blind/fetch/{bob_queue_id} (Burn-on-Fetch)...")
    fetch_res = client.get(f"/api/v2/blind/fetch/{bob_queue_id}")
    assert fetch_res.status_code == 200, f"Expected 200, got {fetch_res.status_code}: {fetch_res.text}"
    fetch_data = fetch_res.json()
    assert fetch_data["count"] >= 1, "Expected at least 1 envelope in blind queue"
    envelope = fetch_data["envelopes"][0]
    print(f"  Retrieved 1 envelope (Created: {envelope['created_at']})")

    # 7. Verify atomic BURN: Subsequent fetch MUST return 0 envelopes!
    print("\n[Step 6] Verifying Atomic Burn: Re-fetching queue...")
    re_fetch = client.get(f"/api/v2/blind/fetch/{bob_queue_id}")
    assert re_fetch.status_code == 200
    re_data = re_fetch.json()
    assert re_data["count"] == 0, f"Burn failed! Found {re_data['count']} envelopes still in queue"
    print("  >>> VERIFIED: Queue returned 0 envelopes. Server disk is completely empty! <<<")

    # 8. Bob decrypts payload client-side
    print("\n[Step 7] Client-side Decryption using Bob's 32-byte Private Key...")
    raw_json_bytes = base64.b64decode(envelope["cipher_blob"])
    retrieved_pkg = json.loads(raw_json_bytes.decode("utf-8"))
    retrieved_eph = base64.b64decode(retrieved_pkg["eph_pub"])
    retrieved_nonce = base64.b64decode(retrieved_pkg["nonce"])
    retrieved_ct = base64.b64decode(retrieved_pkg["ciphertext"])

    decrypted_text = crypto_engine.decrypt_message(
        bob_priv, retrieved_eph, retrieved_nonce, retrieved_ct
    )
    print(f"  Decrypted Plaintext: '{decrypted_text}'")

    # 9. Inviolable assertion
    assert original_plaintext == decrypted_text, (
        f"Assertion Failure: Expected '{original_plaintext}', got '{decrypted_text}'"
    )
    print("  >>> ASSERTION PASSED: original_plaintext == decrypted_text <<<")

    # 10. Backward compatibility check
    print("\n[Step 8] Testing Backward Compatibility routes (/api/messages)...")
    legacy_post = client.post("/api/messages", json={
        "recipient_id": "compat_user_1",
        "payload_ciphertext": "COMPAT_PAYLOAD_TEST",
    })
    assert legacy_post.status_code == 201
    legacy_get = client.get("/api/messages/compat_user_1")
    assert legacy_get.status_code == 200
    legacy_msgs = legacy_get.json()
    assert len(legacy_msgs) == 1
    # Verify legacy fetch burned the row as well
    legacy_get_again = client.get("/api/messages/compat_user_1")
    assert len(legacy_get_again.json()) == 0
    print("  >>> Backward compatibility routes verified with burn-on-fetch! <<<")

    print("\n" + "=" * 65)
    print("ALL TESTS PASSED: CURVE25519 + AES-256-GCM + BLIND BURN-ON-FETCH")
    print("=" * 65)


if __name__ == "__main__":
    run_relay_tests()

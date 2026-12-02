"""
crypto_engine.py - Sekurex Cryptographic Engine
Implements Curve25519 (X25519) Diffie-Hellman key agreement + AES-256-GCM
authenticated encryption with HKDF-SHA256 key derivation.

Cryptographic Specification:
- Public Key: Exactly 32 Bytes (64 hex characters)
- Private Key: Exactly 32 Bytes (64 hex characters)
- Ephemeral Public Key: Exactly 32 Bytes
- Nonce / IV: Exactly 12 Bytes
- Symmetrical Cipher: AES-256-GCM (Hardware-accelerated)
- Key Derivation: HKDF-SHA256 (RFC 5869)
"""

import os
from typing import Tuple
from cryptography.hazmat.primitives.asymmetric import x25519
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes

HKDF_INFO = b"sekurex-v2-blind-relay"


def generate_keypair() -> Tuple[bytes, bytes]:
    """
    Generates a Curve25519 (X25519) keypair.

    Returns:
        (private_bytes_32, public_bytes_32):
            - private_bytes_32: 32 raw bytes of the private key.
            - public_bytes_32: 32 raw bytes of the public key.
    """
    private_key = x25519.X25519PrivateKey.generate()
    public_key = private_key.public_key()
    priv_bytes = private_key.private_bytes_raw()
    pub_bytes = public_key.public_bytes_raw()
    assert len(priv_bytes) == 32, f"Private key must be 32 bytes, got {len(priv_bytes)}"
    assert len(pub_bytes) == 32, f"Public key must be 32 bytes, got {len(pub_bytes)}"
    return priv_bytes, pub_bytes


# Alias for backwards compatibility
generate_user_keypair = generate_keypair


def derive_aes_key(shared_secret: bytes) -> bytes:
    """
    Derives a 256-bit symmetric AES key from an X25519 shared secret using HKDF-SHA256.
    """
    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=None,
        info=HKDF_INFO,
    ).derive(shared_secret)


def encrypt_message(
    recipient_public_bytes: bytes,
    plaintext_str: str,
) -> Tuple[bytes, bytes, bytes]:
    """
    Encrypts a plaintext string for the recipient using X25519 + AES-256-GCM.

    Args:
        recipient_public_bytes: Recipient's 32-byte X25519 public key.
        plaintext_str: Plaintext message string to encrypt.

    Returns:
        (ephemeral_public_bytes, nonce_12, ciphertext_bytes):
            - ephemeral_public_bytes: 32-byte ephemeral public key.
            - nonce_12: 12-byte initialization vector for AES-256-GCM.
            - ciphertext_bytes: AES-256-GCM encrypted payload with authentication tag.
    """
    if len(recipient_public_bytes) != 32:
        raise ValueError(
            f"Recipient public key must be exactly 32 bytes (got {len(recipient_public_bytes)})"
        )

    # 1. Generate ephemeral keypair
    ephemeral_priv = x25519.X25519PrivateKey.generate()
    ephemeral_pub_bytes = ephemeral_priv.public_key().public_bytes_raw()

    # 2. Compute shared secret via Diffie-Hellman exchange
    recipient_pub = x25519.X25519PublicKey.from_public_bytes(recipient_public_bytes)
    shared_secret = ephemeral_priv.exchange(recipient_pub)

    # 3. Derive 32-byte AES key via HKDF-SHA256
    aes_key = derive_aes_key(shared_secret)

    # 4. Generate 12-byte nonce and encrypt with AES-256-GCM
    nonce = os.urandom(12)
    aesgcm = AESGCM(aes_key)
    ciphertext_bytes = aesgcm.encrypt(nonce, plaintext_str.encode("utf-8"), None)

    return ephemeral_pub_bytes, nonce, ciphertext_bytes


def decrypt_message(
    recipient_private_bytes: bytes,
    ephemeral_public_bytes: bytes,
    nonce_12: bytes,
    ciphertext_bytes: bytes,
) -> str:
    """
    Decrypts an encrypted message using the recipient's X25519 private key.

    Args:
        recipient_private_bytes: Recipient's 32-byte X25519 private key.
        ephemeral_public_bytes: 32-byte ephemeral public key sent by the sender.
        nonce_12: 12-byte nonce used during encryption.
        ciphertext_bytes: AES-256-GCM ciphertext including auth tag.

    Returns:
        plaintext_str: The decrypted original UTF-8 message string.
    """
    if len(recipient_private_bytes) != 32:
        raise ValueError(
            f"Recipient private key must be exactly 32 bytes (got {len(recipient_private_bytes)})"
        )
    if len(ephemeral_public_bytes) != 32:
        raise ValueError(
            f"Ephemeral public key must be exactly 32 bytes (got {len(ephemeral_public_bytes)})"
        )

    # 1. Compute shared secret via Diffie-Hellman exchange
    recipient_priv = x25519.X25519PrivateKey.from_private_bytes(recipient_private_bytes)
    ephemeral_pub = x25519.X25519PublicKey.from_public_bytes(ephemeral_public_bytes)
    shared_secret = recipient_priv.exchange(ephemeral_pub)

    # 2. Derive 32-byte AES key via identical HKDF-SHA256
    aes_key = derive_aes_key(shared_secret)

    # 3. Decrypt ciphertext using AES-256-GCM
    aesgcm = AESGCM(aes_key)
    plaintext_bytes = aesgcm.decrypt(nonce_12, ciphertext_bytes, None)

    return plaintext_bytes.decode("utf-8")


if __name__ == "__main__":
    original = "Hello SekureX! Standard Curve25519 (X25519) + AES-256-GCM Decentralized Messenger."

    # 1. Generate keypair for recipient (Bob)
    bob_priv, bob_pub = generate_keypair()
    print(f"Generated Bob Keypair:")
    print(f"  Private Key: {len(bob_priv)} bytes ({bob_priv.hex()[:16]}...)")
    print(f"  Public Key:  {len(bob_pub)} bytes ({bob_pub.hex()})")
    assert len(bob_priv) == 32
    assert len(bob_pub) == 32
    assert len(bob_pub.hex()) == 64

    # 2. Sender encrypts message using Bob's 32-byte public key
    eph_pub, nonce, ciphertext = encrypt_message(bob_pub, original)
    print(f"\nEncrypted Message Package:")
    print(f"  Ephemeral Public Key: {len(eph_pub)} bytes")
    print(f"  Nonce:                {len(nonce)} bytes")
    print(f"  Ciphertext + Tag:     {len(ciphertext)} bytes")
    assert len(eph_pub) == 32
    assert len(nonce) == 12

    # 3. Recipient decrypts message using Bob's private key
    decrypted = decrypt_message(bob_priv, eph_pub, nonce, ciphertext)
    print(f"\nDecrypted Message: '{decrypted}'")

    # 4. Inviolable assertion
    assert original == decrypted, f"Decryption mismatch: '{original}' != '{decrypted}'"
    print("\n[SUCCESS] Self-test passed: original == decrypted assertion verified with Curve25519 + AES-256-GCM.")

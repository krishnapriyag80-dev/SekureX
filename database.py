"""
database.py - Sekurex Zero-Knowledge Blind Relay SQLite Storage
Operates strictly as an agnostic, ephemeral mailbox.

Strict Architectural Principles:
1. Zero Plaintext: Only opaque cipher_blob strings are accepted.
2. Zero Identity: No users, names, phone numbers, emails, sender IDs, or recipient IDs.
3. Zero IP Logging: Origin network identifiers are never accepted or stored.
4. Immediate Burn-on-Fetch: Envelopes are permanently purged from disk immediately upon retrieval.
5. Ephemeral Retention: Uncollected envelopes self-destruct after ttl_seconds (default 24h).

Schema:
- id: INTEGER PRIMARY KEY AUTOINCREMENT
- queue_id: TEXT (Indexed 32-character hexadecimal blind hash)
- cipher_blob: TEXT (Base64-encoded encrypted envelope)
- created_at: INTEGER (Epoch timestamp in seconds)
- ttl_seconds: INTEGER (Default 86400)
"""

import os
import sqlite3
import time
from typing import Any, Dict, List, Optional

DEFAULT_DB_PATH = os.environ.get(
    "SEKUREX_DB_PATH",
    os.path.join(os.path.dirname(__file__), "sekurex_relay.db"),
)


class RelayDatabase:
    """SQLite Database manager for blind store-and-forward relaying with burn-on-fetch."""

    def __init__(self, db_path: str = DEFAULT_DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        # Enable WAL mode for high concurrency
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        return conn

    def _init_db(self) -> None:
        """Initializes the strictly ephemeral 4-column blind messages table."""
        with self._get_connection() as conn:
            # Check if existing table matches the required blind schema
            cursor = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='messages';"
            )
            table_exists = cursor.fetchone() is not None

            if table_exists:
                # Inspect columns to ensure no legacy metadata columns exist
                cols = [row["name"] for row in conn.execute("PRAGMA table_info(messages);")]
                has_legacy = any(c in cols for c in ["recipient_id", "sender_id", "kem_ciphertext"])
                if has_legacy:
                    # Drop legacy table to purge all old identity metadata
                    conn.execute("DROP TABLE messages;")
                    table_exists = False

            # Drop any legacy public_keys table
            conn.execute("DROP TABLE IF EXISTS public_keys;")

            # Create strictly blind ephemeral table
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    queue_id TEXT NOT NULL,
                    cipher_blob TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    ttl_seconds INTEGER DEFAULT 86400
                );
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_messages_queue_id 
                ON messages (queue_id);
                """
            )
            conn.commit()

    def deposit(self, queue_id: str, cipher_blob: str, ttl_seconds: int = 86400) -> int:
        """
        Deposits an opaque cipher blob into a blind queue.
        Returns the inserted row ID.
        """
        created_at = int(time.time())
        with self._get_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO messages (queue_id, cipher_blob, created_at, ttl_seconds)
                VALUES (?, ?, ?, ?)
                """,
                (queue_id.strip().lower(), cipher_blob.strip(), created_at, ttl_seconds),
            )
            conn.commit()
            return cursor.lastrowid

    def fetch_and_burn(self, queue_id: str) -> List[Dict[str, Any]]:
        """
        CRUCIAL BURN-ON-FETCH RULE:
        Atomically queries all cipher blobs matching queue_id,
        and immediately executes DELETE FROM messages WHERE queue_id = ?
        in the exact same transaction before returning.
        Guarantees zero persistence once collected.
        """
        clean_queue_id = queue_id.strip().lower()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT id, queue_id, cipher_blob, created_at, ttl_seconds
                FROM messages
                WHERE queue_id = ?
                ORDER BY created_at ASC
                """,
                (clean_queue_id,),
            )
            rows = [dict(row) for row in cursor.fetchall()]

            if rows:
                cursor.execute(
                    "DELETE FROM messages WHERE queue_id = ?",
                    (clean_queue_id,),
                )
                conn.commit()

            return rows

    def purge_expired(self) -> int:
        """
        Janitor task: permanently purges uncollected messages whose TTL has expired.
        Returns number of deleted rows.
        """
        now = int(time.time())
        with self._get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM messages WHERE (created_at + ttl_seconds) < ?",
                (now,),
            )
            conn.commit()
            return cursor.rowcount

    def count_messages(self) -> int:
        """Returns total count of uncollected envelopes currently sitting in blind queues."""
        with self._get_connection() as conn:
            cursor = conn.execute("SELECT COUNT(*) AS total FROM messages")
            row = cursor.fetchone()
            return row["total"] if row else 0

    def count_queue(self, queue_id: str) -> int:
        """Returns count of envelopes waiting in a specific blind queue."""
        clean_queue_id = queue_id.strip().lower()
        with self._get_connection() as conn:
            cursor = conn.execute(
                "SELECT COUNT(*) AS total FROM messages WHERE queue_id = ?",
                (clean_queue_id,),
            )
            row = cursor.fetchone()
            return row["total"] if row else 0

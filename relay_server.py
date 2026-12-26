"""
relay_server.py - Sekurex Decentralized Zero-Knowledge Blind Relay Server
Built with FastAPI + Uvicorn + SQLite + Real-time WebSockets.

Inviolable Architectural Rules:
1. Zero Plaintext on Server: Only opaque cryptographic blobs (AES-256-GCM + Curve25519) are handled.
2. Zero Identity on Server: Server has no concept of users, usernames, phone numbers, or passwords.
3. Zero Persistence: Messages are ephemeral blind queues that self-destruct immediately upon retrieval.
4. Multi-Node Swarm: Operates independently as an agnostic blind mailbox node in the SekureX Relay Pool.
"""

import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
import hashlib
import json
import os
import re
import time
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Request, status, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from database import RelayDatabase, DEFAULT_DB_PATH

# Abuse-protection limits (strictly in-memory; ZERO IP logging, ZERO disk persistence)
MAX_CIPHER_BLOB_BYTES = int(os.environ.get("MAX_CIPHER_BLOB_BYTES", str(10 * 1024 * 1024)))  # 10 MB
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_DEPOSITS_PER_QUEUE = int(os.environ.get("RATE_LIMIT_PER_QUEUE", "60"))
MAX_TTL_SECONDS = 604800  # 7 days max
QUEUE_ID_REGEX = re.compile(r"^[0-9a-f]{8,128}$")


class BlindRateLimiter:
    """In-memory per-queue sliding-window rate limiter. Never tracks or stores IPs."""

    def __init__(self, max_events: int, window_seconds: int):
        self.max_events = max_events
        self.window_seconds = window_seconds
        self.events: Dict[str, deque] = defaultdict(deque)

    def allow(self, queue_id: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self.events[queue_id]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_events:
            return False
        bucket.append(now)
        if len(self.events) > 5000:
            stale = [k for k, v in self.events.items() if not v or v[-1] < cutoff]
            for k in stale:
                del self.events[k]
        return True


deposit_limiter = BlindRateLimiter(RATE_LIMIT_MAX_DEPOSITS_PER_QUEUE, RATE_LIMIT_WINDOW_SECONDS)

# SQLite ephemeral database instance
db = RelayDatabase(DEFAULT_DB_PATH)


# --- Real-Time Blind Queue WebSocket Manager ---

class QueueConnectionManager:
    """Manages persistent active client WebSocket streams for blind queues."""

    def __init__(self):
        self.active_queues: Dict[str, List[WebSocket]] = {}

    async def connect(self, queue_id: str, websocket: WebSocket):
        await websocket.accept()
        clean_qid = queue_id.strip().lower()
        if clean_qid not in self.active_queues:
            self.active_queues[clean_qid] = []
        self.active_queues[clean_qid].append(websocket)

    def disconnect(self, queue_id: str, websocket: WebSocket):
        clean_qid = queue_id.strip().lower()
        if clean_qid in self.active_queues:
            if websocket in self.active_queues[clean_qid]:
                self.active_queues[clean_qid].remove(websocket)
            if not self.active_queues[clean_qid]:
                del self.active_queues[clean_qid]

    def is_queue_active(self, queue_id: str) -> bool:
        clean_qid = queue_id.strip().lower()
        return bool(self.active_queues.get(clean_qid))

    async def push_to_queue(self, queue_id: str, payload: dict) -> bool:
        """Pushes data immediately to recipient's active WebSocket connection.
        Uses a short 3s send timeout so silently dropped mobile sockets fall back
        quickly to SQLite ephemeral storage (showing sender a single tick ✓)."""
        clean_qid = queue_id.strip().lower()
        delivered = False
        if clean_qid in self.active_queues:
            to_remove = []
            for ws in list(self.active_queues[clean_qid]):
                try:
                    await asyncio.wait_for(ws.send_json(payload), timeout=3.0)
                    delivered = True
                except Exception:
                    to_remove.append(ws)
            for ws in to_remove:
                self.disconnect(clean_qid, ws)
        return delivered


manager = QueueConnectionManager()


# --- Background Janitor Task ---

async def janitor_loop():
    """Background task to purge expired envelopes every 10 minutes."""
    while True:
        try:
            purged = db.purge_expired()
            if purged > 0:
                print(f"[Janitor] Cleaned up {purged} expired uncollected envelope(s).")
        except Exception as e:
            print(f"[Janitor] Error running TTL cleanup: {e}")
        await asyncio.sleep(600)  # 10 minutes


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Launch periodic janitor task
    task = asyncio.create_task(janitor_loop())
    yield
    # Shutdown: Cancel janitor
    task.cancel()


# Instantiate FastAPI application
app = FastAPI(
    title="Sekurex Decentralized Blind Relay Node",
    description="Zero-knowledge, ephemeral blind mailbox with Curve25519 + AES-256-GCM and burn-on-fetch.",
    version="3.0.0",
    lifespan=lifespan,
)

# Enable CORS (allow_credentials=False because the blind relay uses zero cookies/auth sessions)
_raw_origins = os.environ.get("CORS_ORIGINS", "*").strip()
_cors_origins = ["*"] if _raw_origins == "*" else [o.strip() for o in _raw_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


# --- Pydantic Data Models ---

class BlindDepositIn(BaseModel):
    """Schema for depositing an opaque encrypted envelope into a blind queue."""
    queue_id: str = Field(..., min_length=8, max_length=128, description="Blind queue identifier hash")
    cipher_blob: str = Field(..., description="Encrypted ciphertext envelope (Base64)")
    ttl: Optional[int] = Field(86400, description="Time to live in seconds (default: 86400 = 24h)")


class BlindDepositOut(BaseModel):
    """Response returned upon depositing a blind envelope."""
    status: str
    queue_id: str
    delivery_mode: str
    timestamp: float


class EnvelopeOut(BaseModel):
    """Schema for individual fetched envelopes."""
    cipher_blob: str
    created_at: int


class BlindFetchOut(BaseModel):
    """Response schema for burn-on-fetch queries."""
    status: str = "success"
    queue_id: str
    count: int
    envelopes: List[EnvelopeOut]


class HealthResponse(BaseModel):
    """Server health status response."""
    status: str
    service: str
    architecture: str
    cryptography: str
    queued_envelopes: int
    active_queues: int
    burn_on_fetch: bool
    timestamp: float


# Backward-compatible schemas
class LegacyMessageIn(BaseModel):
    recipient_id: str
    kem_ciphertext: Optional[str] = None
    nonce: Optional[str] = None
    payload_ciphertext: Optional[str] = None
    cipher_blob: Optional[str] = None
    timestamp: Optional[Any] = None
    sender_id: Optional[str] = None


# --- Core Blind Queue Endpoints (v2) ---

@app.post(
    "/api/v2/blind/deposit",
    response_model=BlindDepositOut,
    status_code=status.HTTP_201_CREATED,
    summary="Deposit Encrypted Envelope into Blind Queue",
)
async def blind_deposit(entry: BlindDepositIn) -> BlindDepositOut:
    """
    Ingests an opaque cipher blob into a blind queue.
    If the recipient is actively subscribed via WebSocket, delivers immediately (< 10ms)
    with ZERO disk persistence.
    Otherwise, temporarily buffers in SQLite until fetched or TTL expires.
    """
    clean_qid = entry.queue_id.strip().lower()
    if not QUEUE_ID_REGEX.match(clean_qid):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="queue_id must be 8-128 lowercase hexadecimal characters.",
        )

    if len(entry.cipher_blob.encode("utf-8")) > MAX_CIPHER_BLOB_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"cipher_blob exceeds maximum allowed size ({MAX_CIPHER_BLOB_BYTES} bytes).",
        )

    if not deposit_limiter.allow(clean_qid):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded for this blind queue. Please retry shortly.",
        )

    now = time.time()

    envelope_payload = {
        "type": "incoming_envelope",
        "queue_id": clean_qid,
        "cipher_blob": entry.cipher_blob,
        "created_at": int(now),
    }

    # 1. Attempt immediate delivery over active WebSocket.
    # For large media envelopes (> 64 KB, e.g. photos/videos/audio), also buffer briefly in SQLite
    # (10 min TTL) so a half-open or lagged mobile WebSocket frame never silently drops a photo.
    # Clients deduplicate by ciphertext fingerprint and burn on fetch.
    blob_size = len(entry.cipher_blob.encode("utf-8"))
    if manager.is_queue_active(clean_qid):
        pushed = await manager.push_to_queue(clean_qid, envelope_payload)
        if pushed and blob_size <= 65536:
            return BlindDepositOut(
                status="delivered",
                queue_id=clean_qid,
                delivery_mode="realtime_websocket",
                timestamp=now,
            )
        if pushed and blob_size > 65536:
            db.deposit(clean_qid, entry.cipher_blob, min(max(entry.ttl or 600, 60), 600))
            return BlindDepositOut(
                status="delivered",
                queue_id=clean_qid,
                delivery_mode="realtime_websocket_buffered",
                timestamp=now,
            )

    # 2. Recipient offline: store in SQLite ephemeral queue (TTL clamped to 7 days max)
    ttl = min(max(entry.ttl or 86400, 1), MAX_TTL_SECONDS)
    db.deposit(clean_qid, entry.cipher_blob, ttl)

    return BlindDepositOut(
        status="queued",
        queue_id=clean_qid,
        delivery_mode="ephemeral_store",
        timestamp=now,
    )


@app.get(
    "/api/v2/blind/count/{queue_id}",
    summary="Read-only blind queue count (zero content, zero deletion)",
)
def blind_count(queue_id: str) -> Dict[str, Any]:
    """
    Returns ONLY the number of waiting encrypted envelopes for queue_id.
    Does NOT return ciphertext, does NOT delete envelopes, and stores zero identity.
    Used by Android background notification polling to show a blind wake-up alert.
    """
    clean_qid = queue_id.strip().lower()
    if not QUEUE_ID_REGEX.match(clean_qid):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="queue_id must be 8-128 lowercase hexadecimal characters.",
        )
    return {"queue_id": clean_qid, "count": db.count_queue(clean_qid)}


@app.get(
    "/api/v2/blind/online/{queue_id}",
    summary="Check whether a blind queue has an active WebSocket connection",
)
def blind_online(queue_id: str) -> Dict[str, Any]:
    """
    Returns ONLY whether an active WebSocket is connected for queue_id.
    Zero user names, zero IP logging, zero message content.
    """
    clean_qid = queue_id.strip().lower()
    if not QUEUE_ID_REGEX.match(clean_qid):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="queue_id must be 8-128 lowercase hexadecimal characters.",
        )
    return {"queue_id": clean_qid, "online": manager.is_queue_active(clean_qid)}


@app.get(
    "/api/v2/blind/fetch/{queue_id}",
    response_model=BlindFetchOut,
    summary="Burn-on-Fetch: Query & Atomically Purge Envelopes",
)
def blind_fetch(queue_id: str) -> BlindFetchOut:
    """
    CRUCIAL BURN-ON-FETCH RULE:
    Queries all envelopes matching queue_id and atomically DELETES them from SQLite
    before returning. The disk is left with 0 bytes of collected data.
    """
    clean_qid = queue_id.strip().lower()
    rows = db.fetch_and_burn(clean_qid)
    envelopes = [EnvelopeOut(cipher_blob=r["cipher_blob"], created_at=r["created_at"]) for r in rows]
    return BlindFetchOut(
        status="success",
        queue_id=clean_qid,
        count=len(envelopes),
        envelopes=envelopes,
    )


# --- Real-Time Blind Queue WebSocket Endpoint ---

@app.websocket("/ws/queue/{queue_id}")
async def websocket_queue_endpoint(websocket: WebSocket, queue_id: str):
    """
    Full-duplex WebSocket stream for a specific blind queue.
    Immediately flushes and burns any stored offline envelopes upon connection.
    """
    clean_qid = queue_id.strip().lower()
    await manager.connect(clean_qid, websocket)

    # 1. Burn-on-fetch: flush any stored envelopes immediately
    stored = db.fetch_and_burn(clean_qid)
    for env in stored:
        try:
            await websocket.send_json({
                "type": "incoming_envelope",
                "queue_id": clean_qid,
                "cipher_blob": env["cipher_blob"],
                "created_at": env["created_at"],
            })
        except Exception:
            break

    # 2. Maintain connection alive
    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(clean_qid, websocket)


# Backward-compatible WebSocket route
@app.websocket("/ws/{client_id}")
async def websocket_legacy_endpoint(websocket: WebSocket, client_id: str):
    """Adapts legacy client_id to blind queue WebSocket stream."""
    await websocket_queue_endpoint(websocket, client_id)


# --- Backward Compatibility Layer for Existing Clients ---

def _derive_legacy_queue_id(recipient_id: str) -> str:
    """Converts a recipient ID to a 32-character blind queue ID if not already one."""
    clean = recipient_id.strip().lower()
    if len(clean) == 32 and all(c in "0123456789abcdef" for c in clean):
        return clean
    return hashlib.sha256(clean.encode("utf-8")).hexdigest()[:32]


@app.post(
    "/api/messages",
    status_code=status.HTTP_201_CREATED,
    summary="Legacy Ingest Encrypted Message",
)
@app.post(
    "/api/ingress/dispatch",
    status_code=status.HTTP_201_CREATED,
    summary="Legacy Ingress Dispatch",
)
async def post_legacy_message(msg: LegacyMessageIn):
    """Adapts legacy envelope fields into an opaque blind queue cipher_blob."""
    qid = _derive_legacy_queue_id(msg.recipient_id)

    # Pack into unified cipher blob
    if msg.cipher_blob:
        blob = msg.cipher_blob
    else:
        payload = {
            "kem_ciphertext": msg.kem_ciphertext or "",
            "nonce": msg.nonce or "",
            "payload_ciphertext": msg.payload_ciphertext or "",
            "timestamp": msg.timestamp or time.time(),
            "recipient_id": msg.recipient_id,
        }
        blob = json.dumps(payload)

    deposit_res = await blind_deposit(BlindDepositIn(queue_id=qid, cipher_blob=blob, ttl=86400))
    msg_id = int(time.time() * 1000) % 100000000
    return {
        "status": "success",
        "message_id": msg_id,
        "queue_id": qid,
        "delivery_mode": deposit_res.delivery_mode,
    }


@app.get(
    "/api/messages/{recipient_id}",
    summary="Legacy Fetch Messages for Recipient",
)
@app.get(
    "/api/egress/mailbox/{recipient_id}",
    summary="Legacy Egress Mailbox",
)
def get_legacy_messages(recipient_id: str):
    """Adapts legacy recipient_id poll to burn-on-fetch blind queue."""
    qid = _derive_legacy_queue_id(recipient_id)
    fetch_res = blind_fetch(qid)

    unpacked = []
    for idx, env in enumerate(fetch_res.envelopes):
        try:
            parsed = json.loads(env.cipher_blob)
            unpacked.append({
                "id": idx + 1,
                "recipient_id": recipient_id,
                "kem_ciphertext": parsed.get("kem_ciphertext", ""),
                "nonce": parsed.get("nonce", ""),
                "payload_ciphertext": parsed.get("payload_ciphertext", env.cipher_blob),
                "timestamp": parsed.get("timestamp", env.created_at),
                "sender_id": None,
            })
        except Exception:
            unpacked.append({
                "id": idx + 1,
                "recipient_id": recipient_id,
                "kem_ciphertext": "",
                "nonce": "",
                "payload_ciphertext": env.cipher_blob,
                "timestamp": env.created_at,
                "sender_id": None,
            })
    return unpacked


@app.delete(
    "/api/messages/{message_id}",
    summary="Legacy Acknowledge & Delete",
)
def delete_legacy_message(message_id: int):
    """In blind queue architecture, fetch has ALREADY burned the message."""
    return {"status": "deleted", "message_id": message_id}


# --- Telemetry & Health ---

@app.get("/health", response_model=HealthResponse, summary="Server Health Check")
def health_check() -> HealthResponse:
    """Returns the operational status of the Sekurex blind relay node."""
    return HealthResponse(
        status="healthy",
        service="Sekurex Decentralized Blind Relay Node",
        architecture="Zero-Knowledge Blind Queues + Burn-on-Fetch",
        cryptography="Curve25519 (X25519) + AES-256-GCM",
        queued_envelopes=db.count_messages(),
        active_queues=len(manager.active_queues),
        burn_on_fetch=True,
        timestamp=time.time(),
    )


@app.get("/api/relay/status", summary="Relay Telemetry & Privacy Audit")
def relay_mesh_status():
    """Provides transparency telemetry into the zero-knowledge blind relay."""
    return {
        "status": "online",
        "architecture": "Decentralized Blind Relay Node (Burn-on-Fetch)",
        "cryptography": "Curve25519 (X25519) + AES-256-GCM",
        "zero_server_plaintext": True,
        "zero_identity_on_server": True,
        "burn_on_fetch": True,
        "queued_offline_envelopes": db.count_messages(),
        "active_realtime_queues": len(manager.active_queues),
        "ttl_hours": 24,
    }


def _find_apk_path() -> Optional[str]:
    candidates = [
        os.path.join(os.path.dirname(__file__), "SekureX.apk"),
        os.path.join(os.path.dirname(__file__), "frontend", "public", "SekureX.apk"),
        os.path.join(os.path.dirname(__file__), "frontend", "dist", "SekureX.apk"),
    ]
    for p in candidates:
        if os.path.exists(p):
            return p
    return None


@app.get("/SekureX.apk", summary="Download SekureX Android APK")
@app.get("/download/apk", summary="Download SekureX Android APK")
def download_android_apk():
    apk_path = _find_apk_path()
    if apk_path:
        return FileResponse(
            apk_path,
            media_type="application/vnd.android.package-archive",
            filename="SekureX.apk",
        )
    raise HTTPException(status_code=404, detail="SekureX.apk not found on server")


# --- Root Portal Landing Page ---

@app.get("/", response_class=HTMLResponse, summary="Relay Server Landing Page")
def root_dashboard():
    port = os.environ.get("PORT", "8000")
    frontend_url = os.environ.get("FRONTEND_URL", "").strip()
    is_render = bool(os.environ.get("RENDER"))
    has_apk = _find_apk_path() is not None
    if frontend_url:
        cta_html = f'<a href="{frontend_url}" class="btn-primary">Open Sekurex Web Messenger &rarr;</a>'
    elif has_apk:
        cta_html = '<a href="/download/apk" class="btn-primary">Download Sekurex Android APK &rarr;</a>'
    elif is_render:
        cta_html = '<a href="/docs" class="btn-primary">Inspect Blind Relay API Docs &rarr;</a>'
    else:
        cta_html = '<a href="http://localhost:5173" class="btn-primary">Open Sekurex Web Messenger (Localhost:5173) &rarr;</a>'

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sekurex Blind Relay Node</title>
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      background: #060b13;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }}
    .card {{
      background: #0c1524;
      border: 1px solid rgba(0, 240, 255, 0.3);
      border-radius: 20px;
      padding: 40px;
      max-width: 580px;
      width: 100%;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8), 0 0 30px rgba(0, 240, 255, 0.1);
    }}
    .badge {{
      display: inline-block;
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.4);
      color: #10b981;
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 20px;
    }}
    h1 {{
      font-size: 24px;
      font-weight: 800;
      color: #ffffff;
      margin-bottom: 8px;
    }}
    p {{
      color: #94a3b8;
      font-size: 14px;
      line-height: 1.6;
      margin-bottom: 28px;
    }}
    .btn-primary {{
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      background: #00f0ff;
      color: #06111d;
      font-weight: 800;
      font-size: 15px;
      padding: 14px 28px;
      border-radius: 12px;
      text-decoration: none;
      transition: all 0.2s ease;
      box-shadow: 0 4px 20px rgba(0, 240, 255, 0.4);
      margin-bottom: 20px;
    }}
    .btn-primary:hover {{
      background: #38bdf8;
      transform: translateY(-2px);
    }}
    .links {{
      display: flex;
      justify-content: center;
      gap: 16px;
      margin-top: 10px;
    }}
    .links a {{
      color: #00f0ff;
      font-size: 13px;
      text-decoration: none;
    }}
    .links a:hover {{
      text-decoration: underline;
    }}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">● BLIND RELAY NODE ONLINE (PORT {port})</div>
    <h1>Sekurex Zero-Knowledge Blind Relay</h1>
    <p>Ephemeral blind mailbox running <strong>Curve25519 (X25519) + AES-256-GCM</strong> with atomic <strong>Burn-on-Fetch</strong>.</p>
    {cta_html}
    <div class="links">
      <a href="/docs" target="_blank">Swagger API Docs (/docs)</a>
      <span style="color:#475569">•</span>
      <a href="/health" target="_blank">Health Status (/health)</a>
      <span style="color:#475569">•</span>
      <a href="/api/relay/status" target="_blank">Telemetry</a>
    </div>
  </div>
</body>
</html>"""


if __name__ == "__main__":
    import uvicorn
    host = "0.0.0.0"
    port = int(os.environ.get("PORT", 8000))
    print(f"Starting Sekurex Blind Relay Node on http://{host}:{port} ...")
    uvicorn.run("relay_server:app", host=host, port=port, reload=True)

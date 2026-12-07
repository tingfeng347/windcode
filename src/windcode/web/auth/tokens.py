from __future__ import annotations

import hashlib
import json
import os
import secrets
import socket
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from uuid import uuid4


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _hash_token(plaintext: str) -> str:
    return hashlib.sha256(plaintext.encode("utf-8")).hexdigest()


def detect_lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            ip = str(sock.getsockname()[0])
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return None


@dataclass(frozen=True, slots=True)
class RemoteTokenRecord:
    token_id: str
    name: str
    sha256: str
    created_at: str
    last_used_at: str | None = None

    def to_public_dict(self) -> dict[str, object]:
        return {
            "id": self.token_id,
            "name": self.name,
            "created_at": self.created_at,
            "last_used_at": self.last_used_at,
        }

    def to_storage_dict(self) -> dict[str, object]:
        return {
            "id": self.token_id,
            "name": self.name,
            "sha256": self.sha256,
            "created_at": self.created_at,
            "last_used_at": self.last_used_at,
        }


@dataclass(frozen=True, slots=True)
class PairingChallenge:
    code: str
    expires_at: datetime


@dataclass(frozen=True, slots=True)
class WsTicket:
    ticket: str
    token_id: str
    expires_at: datetime


class RemoteAuthStore:
    """Manage remote access toggle, SHA-256 named tokens, pairing codes, and WS tickets."""

    def __init__(self, path: Path, *, enabled: bool = False) -> None:
        self.path = path
        self.enabled = enabled
        self.allowed_origins: tuple[str, ...] = ()
        self._tokens: dict[str, RemoteTokenRecord] = {}
        self._pairings: dict[str, PairingChallenge] = {}
        self._tickets: dict[str, WsTicket] = {}
        self._load()
        if enabled and not self.enabled:
            self.enabled = True
            self._write()

    def _load(self) -> None:
        try:
            raw_obj = cast(object, json.loads(self.path.read_text(encoding="utf-8")))
        except (FileNotFoundError, OSError, json.JSONDecodeError):
            return
        if not isinstance(raw_obj, dict):
            return
        raw = cast(dict[str, object], raw_obj)
        self.enabled = bool(raw.get("enabled", False))
        origins = raw.get("allowed_origins", [])
        if isinstance(origins, list):
            self.allowed_origins = tuple(
                str(item).strip() for item in cast(list[object], origins) if str(item).strip()
            )
        tokens = raw.get("tokens", [])
        if isinstance(tokens, list):
            for entry in cast(list[object], tokens):
                if not isinstance(entry, dict):
                    continue
                item = cast(dict[str, object], entry)
                token_id = str(item.get("id", "")).strip()
                sha256 = str(item.get("sha256", "")).strip()
                if not token_id or not sha256:
                    continue
                self._tokens[token_id] = RemoteTokenRecord(
                    token_id=token_id,
                    name=str(item.get("name", "token")),
                    sha256=sha256,
                    created_at=str(item.get("created_at", "")),
                    last_used_at=(
                        None if item.get("last_used_at") is None else str(item.get("last_used_at"))
                    ),
                )

    def _write(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        payload = {
            "enabled": self.enabled,
            "allowed_origins": list(self.allowed_origins),
            "tokens": [record.to_storage_dict() for record in self._tokens.values()],
        }
        temporary = self.path.with_suffix(f".tmp-{uuid4().hex}")
        try:
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
                json.dump(payload, stream, ensure_ascii=False, indent=2, sort_keys=True)
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            temporary.replace(self.path)
        finally:
            temporary.unlink(missing_ok=True)

    def configure(
        self,
        *,
        enabled: bool | None = None,
        allowed_origins: tuple[str, ...] | None = None,
    ) -> None:
        if enabled is not None:
            self.enabled = enabled
        if allowed_origins is not None:
            self.allowed_origins = tuple(
                origin.strip() for origin in allowed_origins if origin.strip()
            )
        self._write()

    def list_tokens(self) -> tuple[RemoteTokenRecord, ...]:
        return tuple(self._tokens.values())

    def create_token(self, name: str) -> tuple[RemoteTokenRecord, str]:
        cleaned = name.strip() or "remote-token"
        token_id = uuid4().hex[:12]
        plaintext = f"wc_{secrets.token_urlsafe(24)}"
        record = RemoteTokenRecord(
            token_id=token_id,
            name=cleaned,
            sha256=_hash_token(plaintext),
            created_at=_utc_now().isoformat(),
        )
        self._tokens[token_id] = record
        self._write()
        return record, plaintext

    def revoke_token(self, token_id: str) -> bool:
        removed = self._tokens.pop(token_id, None)
        if removed is None:
            return False
        self._write()
        return True

    def verify_bearer(self, plaintext: str | None) -> RemoteTokenRecord | None:
        if not plaintext:
            return None
        digest = _hash_token(plaintext.strip())
        for token_id, record in tuple(self._tokens.items()):
            if secrets.compare_digest(record.sha256, digest):
                updated = RemoteTokenRecord(
                    token_id=record.token_id,
                    name=record.name,
                    sha256=record.sha256,
                    created_at=record.created_at,
                    last_used_at=_utc_now().isoformat(),
                )
                self._tokens[token_id] = updated
                self._write()
                return updated
        return None

    def create_pairing_code(self, *, ttl_seconds: int = 300) -> PairingChallenge:
        now = _utc_now()
        self._prune_expired(now)
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        challenge = PairingChallenge(code=code, expires_at=now + timedelta(seconds=ttl_seconds))
        self._pairings[code] = challenge
        return challenge

    def redeem_pairing_code(
        self, code: str, *, client_name: str = "paired-browser"
    ) -> tuple[RemoteTokenRecord, str] | None:
        now = _utc_now()
        self._prune_expired(now)
        normalized = code.strip().upper()
        challenge = self._pairings.pop(normalized, None)
        if challenge is None or challenge.expires_at < now:
            return None
        if not self.enabled:
            self.enabled = True
        return self.create_token(client_name)

    def issue_ws_ticket(self, token_id: str, *, ttl_seconds: int = 30) -> WsTicket:
        now = _utc_now()
        self._prune_expired(now)
        ticket = secrets.token_urlsafe(24)
        entry = WsTicket(
            ticket=ticket,
            token_id=token_id,
            expires_at=now + timedelta(seconds=ttl_seconds),
        )
        self._tickets[ticket] = entry
        return entry

    def consume_ws_ticket(self, ticket: str | None) -> str | None:
        if not ticket:
            return None
        now = _utc_now()
        self._prune_expired(now)
        entry = self._tickets.pop(ticket.strip(), None)
        if entry is None or entry.expires_at < now:
            return None
        if entry.token_id != "loopback" and entry.token_id not in self._tokens:
            return None
        return entry.token_id

    def _prune_expired(self, now: datetime) -> None:
        expired_pairings = [key for key, item in self._pairings.items() if item.expires_at < now]
        for key in expired_pairings:
            self._pairings.pop(key, None)
        expired_tickets = [key for key, item in self._tickets.items() if item.expires_at < now]
        for key in expired_tickets:
            self._tickets.pop(key, None)

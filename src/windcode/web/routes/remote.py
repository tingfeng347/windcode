# pyright: reportUnusedFunction=false

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from windcode.web.auth import detect_lan_ip, is_direct_loopback
from windcode.web.routes.schemas import get_auth_store


class RemoteConfigPatch(BaseModel):
    enabled: bool | None = None
    allowed_origins: tuple[str, ...] | None = None


class TokenCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PairRedeemRequest(BaseModel):
    code: str = Field(min_length=4, max_length=24)
    client_name: str = "remote-browser"


def _require_local_admin(request: Request) -> None:
    client_host = request.client.host if request.client is not None else None
    if not is_direct_loopback(
        url_hostname=request.url.hostname,
        host_header=request.headers.get("host"),
        origin_header=request.headers.get("origin"),
        client_host=client_host,
        headers=request.headers,
    ):
        raise HTTPException(403, "remote configuration requires local loopback access")


def create_remote_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/auth/status")
    async def auth_status(request: Request) -> dict[str, object]:
        store = get_auth_store(request)
        client_host = request.client.host if request.client is not None else None
        loopback = is_direct_loopback(
            url_hostname=request.url.hostname,
            host_header=request.headers.get("host"),
            origin_header=request.headers.get("origin"),
            client_host=client_host,
            headers=request.headers,
        )
        return {
            "remote_enabled": store.enabled,
            "is_loopback": loopback,
            "requires_auth": not loopback,
        }

    @router.post("/api/v1/auth/pair/redeem")
    async def redeem_pair(body: PairRedeemRequest, request: Request) -> dict[str, object]:
        store = get_auth_store(request)
        redeemed = store.redeem_pairing_code(body.code, client_name=body.client_name)
        if redeemed is None:
            raise HTTPException(401, "invalid or expired pairing code")
        record, plaintext = redeemed
        return {
            "token": plaintext,
            "token_info": record.to_public_dict(),
        }

    @router.post("/api/v1/auth/ws-ticket")
    async def issue_ws_ticket(request: Request) -> dict[str, object]:
        store = get_auth_store(request)
        token_id = str(getattr(request.state, "auth_token_id", "loopback"))
        ticket = store.issue_ws_ticket(token_id)
        return {
            "ticket": ticket.ticket,
            "expires_at": ticket.expires_at.isoformat(),
        }

    @router.get("/api/v1/remote/config")
    async def get_remote_config(request: Request) -> dict[str, object]:
        store = get_auth_store(request)
        port = request.url.port or 8765
        lan_ip = detect_lan_ip()
        return {
            "enabled": store.enabled,
            "allowed_origins": list(store.allowed_origins),
            "lan_url": None if lan_ip is None else f"http://{lan_ip}:{port}",
            "tokens": [record.to_public_dict() for record in store.list_tokens()],
        }

    @router.patch("/api/v1/remote/config")
    async def update_remote_config(body: RemoteConfigPatch, request: Request) -> dict[str, object]:
        _require_local_admin(request)
        store = get_auth_store(request)
        store.configure(enabled=body.enabled, allowed_origins=body.allowed_origins)
        return {
            "enabled": store.enabled,
            "allowed_origins": list(store.allowed_origins),
        }

    @router.post("/api/v1/remote/tokens")
    async def create_token(body: TokenCreateRequest, request: Request) -> dict[str, object]:
        _require_local_admin(request)
        store = get_auth_store(request)
        record, plaintext = store.create_token(body.name)
        return {"token": plaintext, "token_info": record.to_public_dict()}

    @router.delete("/api/v1/remote/tokens/{token_id}")
    async def revoke_token(token_id: str, request: Request) -> dict[str, bool]:
        _require_local_admin(request)
        store = get_auth_store(request)
        if not store.revoke_token(token_id):
            raise HTTPException(404, "token not found")
        return {"ok": True}

    @router.post("/api/v1/remote/pair")
    async def create_pairing(request: Request) -> dict[str, object]:
        _require_local_admin(request)
        store = get_auth_store(request)
        challenge = store.create_pairing_code()
        port = request.url.port or 8765
        lan_ip = detect_lan_ip()
        base_url = f"http://{lan_ip or '127.0.0.1'}:{port}"
        return {
            "code": challenge.code,
            "expires_at": challenge.expires_at.isoformat(),
            "connect_url": f"{base_url}/?pair={challenge.code}",
        }

    return router

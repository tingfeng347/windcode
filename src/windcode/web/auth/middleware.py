from __future__ import annotations

from collections.abc import Mapping
from urllib.parse import urlparse

from fastapi import Request, WebSocket
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from windcode.web.auth.tokens import RemoteAuthStore

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "testserver", "testclient"})
PROXY_HEADERS = ("forwarded", "x-forwarded-for", "x-forwarded-host", "x-real-ip", "via")


def _extract_host_name(host_header: str | None) -> str | None:
    if not host_header:
        return None
    raw = host_header.strip()
    if raw.startswith("["):
        end = raw.find("]")
        return raw[1:end].lower() if end != -1 else None
    return raw.split(":", 1)[0].lower()


def _has_proxy_headers(headers: Mapping[str, str]) -> bool:
    lowered = {key.lower() for key in headers}
    return any(header in lowered for header in PROXY_HEADERS)


def is_direct_loopback(
    *,
    url_hostname: str | None,
    host_header: str | None,
    origin_header: str | None,
    client_host: str | None,
    headers: Mapping[str, str],
) -> bool:
    if _has_proxy_headers(headers):
        return False
    if url_hostname not in LOOPBACK_HOSTS:
        return False
    parsed_host = _extract_host_name(host_header)
    if parsed_host is not None and parsed_host not in LOOPBACK_HOSTS:
        return False
    if client_host is not None and client_host not in LOOPBACK_HOSTS:
        return False
    if origin_header is not None:
        origin_host = urlparse(origin_header).hostname
        if origin_host not in LOOPBACK_HOSTS:
            return False
    return True


def _origin_allowed(origin_header: str | None, auth_store: RemoteAuthStore) -> bool:
    if origin_header is None:
        return True
    origin_host = urlparse(origin_header).hostname
    if origin_host in LOOPBACK_HOSTS:
        return True
    if not auth_store.allowed_origins:
        return True
    return "*" in auth_store.allowed_origins or origin_header in auth_store.allowed_origins


def _bearer_token(headers: Mapping[str, str]) -> str | None:
    auth = headers.get("authorization")
    if not auth:
        return None
    prefix, _, token = auth.partition(" ")
    if prefix.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


def _is_public_path(path: str) -> bool:
    if path == "/health":
        return True
    if path in {
        "/api/v1/auth/status",
        "/api/v1/auth/pair/redeem",
    }:
        return True
    if path == "/api" or path.startswith("/api/"):
        return False
    # Non-API paths serve the SPA shell and static assets; they contain no session data.
    return True


class AccessControlMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: object, *, auth_store: RemoteAuthStore) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self.auth_store = auth_store

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        path = request.url.path
        if _is_public_path(path):
            return await call_next(request)

        client_host = request.client.host if request.client is not None else None
        origin = request.headers.get("origin")
        loopback = is_direct_loopback(
            url_hostname=request.url.hostname,
            host_header=request.headers.get("host"),
            origin_header=origin,
            client_host=client_host,
            headers=request.headers,
        )
        if loopback:
            request.state.auth_token_id = "loopback"
            return await call_next(request)

        if not self.auth_store.enabled:
            return Response("Forbidden", status_code=403)
        if not _origin_allowed(origin, self.auth_store):
            return Response("Forbidden origin", status_code=403)

        record = self.auth_store.verify_bearer(_bearer_token(request.headers))
        if record is None:
            return Response("Unauthorized", status_code=401)
        request.state.auth_token_id = record.token_id
        return await call_next(request)


def authorize_websocket(websocket: WebSocket, auth_store: RemoteAuthStore) -> bool:
    client_host = websocket.client.host if websocket.client is not None else None
    origin = websocket.headers.get("origin")
    loopback = is_direct_loopback(
        url_hostname=websocket.url.hostname,
        host_header=websocket.headers.get("host"),
        origin_header=origin,
        client_host=client_host,
        headers=websocket.headers,
    )
    if loopback:
        return True
    if not auth_store.enabled or not _origin_allowed(origin, auth_store):
        return False
    ticket = websocket.query_params.get("ticket")
    if auth_store.consume_ws_ticket(ticket) is not None:
        return True
    token = websocket.query_params.get("token") or _bearer_token(websocket.headers)
    return auth_store.verify_bearer(token) is not None

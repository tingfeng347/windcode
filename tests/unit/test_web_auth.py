# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false

from pathlib import Path

from fastapi.testclient import TestClient

from windcode.web.app import create_web_app


def test_proxy_headers_prevent_loopback_bypass(tmp_path: Path) -> None:
    app = create_web_app(web_root=tmp_path / "web", remote_enabled=False)
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/workspaces",
            headers={"host": "127.0.0.1:8765", "x-forwarded-for": "203.0.113.9"},
        )
        assert response.status_code == 403


def test_remote_mode_enforces_bearer_token_and_pairing_flow(tmp_path: Path) -> None:
    app = create_web_app(web_root=tmp_path / "web", remote_enabled=True)
    with TestClient(app) as client:
        # Proxy header forces remote auth even when host looks local.
        unauth = client.get(
            "/api/v1/workspaces",
            headers={"host": "127.0.0.1:8765", "x-forwarded-for": "198.51.100.4"},
        )
        assert unauth.status_code == 401

        # Loopback admin creates a one-time pairing code.
        pair = client.post("/api/v1/remote/pair")
        assert pair.status_code == 200
        code = pair.json()["code"]

        # Remote client redeems pairing code for a named token.
        redeemed = client.post(
            "/api/v1/auth/pair/redeem",
            json={"code": code, "client_name": "ipad"},
            headers={"host": "remote.lan", "x-forwarded-for": "198.51.100.4"},
        )
        assert redeemed.status_code == 200
        token = redeemed.json()["token"]
        token_id = redeemed.json()["token_info"]["id"]

        # Second redemption of same single-use code fails.
        replay = client.post(
            "/api/v1/auth/pair/redeem",
            json={"code": code, "client_name": "attacker"},
        )
        assert replay.status_code == 401

        # Remote request with Bearer token succeeds.
        authed = client.get(
            "/api/v1/workspaces",
            headers={
                "host": "remote.lan",
                "x-forwarded-for": "198.51.100.4",
                "authorization": f"Bearer {token}",
            },
        )
        assert authed.status_code == 200

        # Single-use ws-ticket issued with Bearer token works once.
        ticket_resp = client.post(
            "/api/v1/auth/ws-ticket",
            headers={
                "host": "remote.lan",
                "x-forwarded-for": "198.51.100.4",
                "authorization": f"Bearer {token}",
            },
        )
        assert ticket_resp.status_code == 200
        ticket = ticket_resp.json()["ticket"]

        ws_url = f"/api/v1/ws/workspace/missing?ticket={ticket}"
        with client.websocket_connect(
            ws_url,
            headers={"host": "remote.lan", "x-forwarded-for": "198.51.100.4"},
        ) as ws:
            ws.close()

        # Revoking token blocks further access.
        revoked = client.delete(f"/api/v1/remote/tokens/{token_id}")
        assert revoked.status_code == 200
        blocked = client.get(
            "/api/v1/workspaces",
            headers={
                "host": "remote.lan",
                "x-forwarded-for": "198.51.100.4",
                "authorization": f"Bearer {token}",
            },
        )
        assert blocked.status_code == 401

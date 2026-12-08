from __future__ import annotations

import threading
import webbrowser
from pathlib import Path

import uvicorn

from windcode.config import default_user_storage_root
from windcode.web.app import create_web_app
from windcode.web.auth import RemoteAuthStore, detect_lan_ip


def run_web_server(
    workspace: Path,
    *,
    host: str = "127.0.0.1",
    port: int = 8765,
    open_browser: bool = True,
    remote: bool = False,
) -> None:
    remote_mode = remote or host not in {"127.0.0.1", "localhost", "::1"}
    if remote_mode:
        web_root = default_user_storage_root() / "web"
        auth_store = RemoteAuthStore(web_root / "remote_auth.json", enabled=True)
        if not auth_store.list_tokens():
            record, plaintext = auth_store.create_token("bootstrap")
            lan_ip = detect_lan_ip() or host
            print(
                f"[windcode] remote mode enabled; bootstrap token ({record.token_id}): {plaintext}",
                flush=True,
            )
            print(f"[windcode] remote URL: http://{lan_ip}:{port}", flush=True)
    url = f"http://{'127.0.0.1' if host == '0.0.0.0' else host}:{port}"
    if open_browser:
        timer = threading.Timer(0.8, lambda: webbrowser.open(url))
        timer.daemon = True
        timer.start()
    uvicorn.run(
        create_web_app(initial_workspace=workspace, remote_enabled=remote_mode),
        host=host,
        port=port,
        timeout_keep_alive=65,
    )

# pyright: reportUnusedFunction=false

from __future__ import annotations

import asyncio
import codecs
import contextlib
import os
import shutil
import signal
import struct
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import cast

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from windcode.web.auth import RemoteAuthStore, authorize_websocket
from windcode.web.runtime import WebRuntimeManager


def _manager(websocket: WebSocket) -> WebRuntimeManager:
    return cast(WebRuntimeManager, websocket.app.state.runtime)


def _auth(websocket: WebSocket) -> RemoteAuthStore:
    return cast(RemoteAuthStore, websocket.app.state.auth_store)


def _default_shell() -> str:
    env_shell = os.environ.get("SHELL")
    if env_shell and Path(env_shell).is_file():
        return env_shell
    for candidate in ("/bin/zsh", "/bin/bash", "/bin/sh"):
        if Path(candidate).is_file():
            return candidate
    found = shutil.which("sh")
    return found or "/bin/sh"


def _set_winsize(fd: int, rows: int, cols: int) -> None:
    if os.name != "posix":
        return
    import fcntl
    import termios

    bounded_rows = max(4, min(rows, 500))
    bounded_cols = max(10, min(cols, 500))
    winsize = struct.pack("HHHH", bounded_rows, bounded_cols, 0, 0)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)


def build_pty_env(base_env: Mapping[str, str] | None = None) -> dict[str, str]:
    """Construct PTY environment forcing full xterm color and UTF-8 support."""
    env = dict(os.environ if base_env is None else base_env)
    env["TERM"] = "xterm-256color"
    env["COLORTERM"] = "truecolor"
    env["TERM_PROGRAM"] = "windcode"
    env.setdefault("LANG", "en_US.UTF-8")
    return env


def _spawn_pty_shell(cwd: Path, rows: int, cols: int) -> tuple[int, subprocess.Popen[bytes]]:
    if sys.platform == "win32":
        raise NotImplementedError("POSIX PTYs are unavailable on Windows.")

    import pty

    master_fd, slave_fd = pty.openpty()
    _set_winsize(slave_fd, rows, cols)
    shell = _default_shell()
    env = build_pty_env()
    process = subprocess.Popen(
        [shell, "-i"],
        stdin=slave_fd,
        stdout=slave_fd,
        stderr=slave_fd,
        cwd=str(cwd),
        env=env,
        start_new_session=True,
        close_fds=True,
    )
    os.close(slave_fd)
    os.set_blocking(master_fd, False)
    return master_fd, process


def create_terminal_router() -> APIRouter:
    router = APIRouter()

    @router.websocket("/api/v1/ws/terminal")
    async def terminal_ws(
        websocket: WebSocket,
        workspace_id: str,
        cols: int = 100,
        rows: int = 30,
    ) -> None:
        if not authorize_websocket(websocket, _auth(websocket)):
            await websocket.close(code=1008)
            return
        await websocket.accept()

        if os.name != "posix":
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Interactive PTY terminal currently requires POSIX (macOS/Linux).",
                }
            )
            await websocket.close(code=1000)
            return

        try:
            runtime = await _manager(websocket).get(workspace_id)
        except (KeyError, RuntimeError, OSError):
            await websocket.close(code=1008)
            return

        master_fd, process = await asyncio.to_thread(
            _spawn_pty_shell, runtime.entry.path, rows, cols
        )

        loop = asyncio.get_running_loop()
        output_queue: asyncio.Queue[bytes | None] = asyncio.Queue()

        def on_pty_read() -> None:
            try:
                chunk = os.read(master_fd, 4096)
            except BlockingIOError:
                return
            except OSError:
                output_queue.put_nowait(None)
                return
            if not chunk:
                output_queue.put_nowait(None)
                return
            output_queue.put_nowait(chunk)

        loop.add_reader(master_fd, on_pty_read)

        async def pump_output() -> None:
            decoder = codecs.getincrementaldecoder("utf-8")("replace")
            try:
                while True:
                    chunk = await output_queue.get()
                    if chunk is None:
                        tail = decoder.decode(b"", final=True)
                        if tail:
                            await websocket.send_json({"type": "output", "data": tail})
                        await websocket.send_json({"type": "exit", "code": process.poll()})
                        break
                    text = decoder.decode(chunk)
                    if text:
                        await websocket.send_json({"type": "output", "data": text})
            except (WebSocketDisconnect, asyncio.CancelledError, OSError):
                return

        async def pump_input() -> None:
            try:
                while True:
                    raw = await websocket.receive_json()
                    if not isinstance(raw, dict):
                        continue
                    payload = cast(dict[str, object], raw)
                    msg_type = payload.get("type")
                    if msg_type == "input":
                        data = str(payload.get("data", ""))
                        if data:
                            os.write(master_fd, data.encode("utf-8"))
                    elif msg_type == "resize":
                        new_rows = int(str(payload.get("rows", rows)))
                        new_cols = int(str(payload.get("cols", cols)))
                        _set_winsize(master_fd, new_rows, new_cols)
            except (WebSocketDisconnect, asyncio.CancelledError, OSError):
                return

        sender = asyncio.create_task(pump_output())
        receiver = asyncio.create_task(pump_input())
        try:
            _done, pending = await asyncio.wait(
                {sender, receiver},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
        except (WebSocketDisconnect, RuntimeError, OSError):
            pass
        finally:
            with contextlib.suppress(Exception):
                loop.remove_reader(master_fd)
            with contextlib.suppress(OSError):
                os.close(master_fd)
            if process.poll() is None:
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(process.pid, signal.SIGTERM)
                with contextlib.suppress(subprocess.TimeoutExpired):
                    await asyncio.to_thread(process.wait, 1.5)
                if process.poll() is None:
                    with contextlib.suppress(ProcessLookupError, PermissionError):
                        os.killpg(process.pid, signal.SIGKILL)
            sender.cancel()
            receiver.cancel()

    return router

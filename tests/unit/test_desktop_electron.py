from __future__ import annotations

import os
import subprocess
from pathlib import Path
from typing import Any

import pytest

from windcode.desktop import find_desktop_launcher, launch_desktop


def test_find_desktop_launcher_prefers_env_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    binary = tmp_path / "windcode-electron"
    binary.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    binary.chmod(0o755)
    monkeypatch.setenv("WINDCODE_ELECTRON_BIN", str(binary))

    cmd, cwd = find_desktop_launcher(repo_root=tmp_path)
    assert cmd == [str(binary)]
    assert cwd is None


def test_find_desktop_launcher_rejects_invalid_env_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("WINDCODE_ELECTRON_BIN", str(tmp_path / "missing"))
    with pytest.raises(RuntimeError, match="WINDCODE_ELECTRON_BIN"):
        find_desktop_launcher(repo_root=tmp_path)


def test_find_desktop_launcher_uses_repo_pnpm_workspace(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("WINDCODE_ELECTRON_BIN", raising=False)
    desktop_dir = tmp_path / "desktop"
    desktop_dir.mkdir()
    (desktop_dir / "package.json").write_text("{}", encoding="utf-8")

    def fake_which(name: str) -> str | None:
        if name == "pnpm":
            return "/usr/local/bin/pnpm"
        return None

    monkeypatch.setattr("windcode.desktop.electron.shutil.which", fake_which)
    monkeypatch.setattr("windcode.desktop.electron._MAC_APP_EXECUTABLE", tmp_path / "AbsentApp")

    cmd, cwd = find_desktop_launcher(repo_root=tmp_path)
    assert cmd == ["/usr/local/bin/pnpm", "--dir", str(desktop_dir), "dev"]
    assert cwd == desktop_dir


def test_find_desktop_launcher_raises_clear_error_when_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def none_which(_name: str) -> str | None:
        return None

    monkeypatch.delenv("WINDCODE_ELECTRON_BIN", raising=False)
    monkeypatch.setattr("windcode.desktop.electron.shutil.which", none_which)
    monkeypatch.setattr("windcode.desktop.electron._MAC_APP_EXECUTABLE", tmp_path / "AbsentApp")

    with pytest.raises(RuntimeError, match="Electron"):
        find_desktop_launcher(repo_root=tmp_path)


def test_launch_desktop_passes_workspace_and_dimensions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    workspace = tmp_path / "project"
    workspace.mkdir()
    captured: dict[str, Any] = {}
    captured_env: dict[str, str] = {}

    def fake_launcher(repo_root: Path | None = None) -> tuple[list[str], Path | None]:
        _ = repo_root
        return ["/usr/local/bin/windcode-desktop"], tmp_path

    monkeypatch.setattr("windcode.desktop.electron.find_desktop_launcher", fake_launcher)

    def fake_run(
        cmd: list[str],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        check: bool = False,
    ) -> subprocess.CompletedProcess[str]:
        captured["cmd"] = cmd
        captured["cwd"] = cwd
        captured["check"] = check
        if env is not None:
            captured_env.update(env)
        return subprocess.CompletedProcess(cmd, 0)

    monkeypatch.setattr("windcode.desktop.electron.subprocess.run", fake_run)

    code = launch_desktop(workspace, width=1440, height=900)
    assert code == 0
    assert captured["cmd"] == ["/usr/local/bin/windcode-desktop"]
    assert captured["cwd"] == tmp_path
    assert captured["check"] is False
    ws_env = captured_env["WINDCODE_WORKSPACE"]
    assert ws_env == str(workspace.resolve())
    assert captured_env["WINDCODE_WINDOW_WIDTH"] == "1440"
    assert captured_env["WINDCODE_WINDOW_HEIGHT"] == "900"
    assert os.path.isabs(ws_env)

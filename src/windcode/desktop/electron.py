"""Electron desktop shell discovery and launch helpers."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

__all__ = ["find_desktop_launcher", "launch_desktop"]

_MAC_APP_EXECUTABLE = Path("/Applications/Windcode.app/Contents/MacOS/Windcode")


def _default_repo_desktop_dir() -> Path:
    return Path(__file__).resolve().parents[3] / "desktop"


def find_desktop_launcher(repo_root: Path | None = None) -> tuple[list[str], Path | None]:
    """Locate the command required to launch the Windcode Electron shell.

    Resolution order:
    1. ``WINDCODE_ELECTRON_BIN`` environment variable override.
    2. Packaged desktop executable on ``PATH`` (``windcode-desktop``) or macOS app bundle.
    3. Repository ``desktop/`` Electron workspace package launched via ``pnpm``.
    """
    override = os.environ.get("WINDCODE_ELECTRON_BIN", "").strip()
    if override:
        candidate = Path(override).expanduser()
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return [str(candidate)], None
        raise RuntimeError(f"WINDCODE_ELECTRON_BIN is not an executable file: {override}")

    packaged = shutil.which("windcode-desktop")
    if packaged:
        return [packaged], None

    if sys.platform == "darwin" and _MAC_APP_EXECUTABLE.is_file():
        return [str(_MAC_APP_EXECUTABLE)], None

    desktop_dir = repo_root / "desktop" if repo_root is not None else _default_repo_desktop_dir()
    if (desktop_dir / "package.json").is_file():
        pnpm = shutil.which("pnpm")
        if pnpm:
            return [pnpm, "--dir", str(desktop_dir), "dev"], desktop_dir
        raise RuntimeError(
            "Found the Electron workspace under 'desktop/', but 'pnpm' is not installed. "
            "Install pnpm or use 'windcode web' instead."
        )

    raise RuntimeError(
        "Windcode Desktop (Electron) executable was not found. "
        "Run 'pnpm --dir desktop dev' from a source checkout or install the packaged desktop app, "
        "or use 'windcode web'."
    )


def launch_desktop(workspace: Path, *, width: int = 1280, height: int = 820) -> int:
    """Launch the Windcode Electron desktop shell bound to *workspace*."""
    resolved = workspace.expanduser().resolve()
    if not resolved.is_dir():
        raise ValueError(f"workspace is not a directory: {resolved}")
    if width <= 0 or height <= 0:
        raise ValueError("window width and height must be positive integers")

    cmd, cwd = find_desktop_launcher()
    env = os.environ.copy()
    env["WINDCODE_WORKSPACE"] = str(resolved)
    env["WINDCODE_WINDOW_WIDTH"] = str(width)
    env["WINDCODE_WINDOW_HEIGHT"] = str(height)
    completed = subprocess.run(cmd, cwd=cwd, env=env, check=False)
    return int(completed.returncode)

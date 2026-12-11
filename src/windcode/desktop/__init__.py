"""Windcode Electron desktop application launcher.

:func:`launch_desktop` locates either the packaged Electron desktop binary or
the workspace ``desktop/`` Electron app and spawns it bound to the requested
project directory.
"""

from __future__ import annotations

from windcode.desktop.electron import find_desktop_launcher, launch_desktop

__all__ = ["find_desktop_launcher", "launch_desktop"]

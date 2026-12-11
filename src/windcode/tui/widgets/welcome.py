from __future__ import annotations

import os
from pathlib import Path

from rich.text import Text as RichText
from textual.app import ComposeResult
from textual.containers import Vertical
from textual.events import Resize
from textual.timer import Timer
from textual.widgets import Static

from windcode.tui.permission_display import permission_label, permission_style
from windcode.tui.widgets.welcome_logo import (
    LOGO_FRAME_COUNT,
    LOGO_FRAME_INTERVAL,
    LOGO_HEIGHT,
    LOGO_WIDTH,
    WORDMARK,
    WORDMARK_COLOR,
    logo_frame,
)

MCP_SPINNER_FRAMES = ("⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏")
COMPACT_LOGO = RichText(WORDMARK, style=WORDMARK_COLOR, justify="center", no_wrap=True)


class WelcomeView(Vertical):
    """Brand-focused empty state for a new Windcode session."""

    def __init__(
        self,
        *,
        model: str,
        permission: str,
        sandbox: bool,
        workspace: Path,
        id: str | None = None,
    ) -> None:
        super().__init__(id=id)
        self._model = model
        self._permission = permission
        self._sandbox = sandbox
        self._workspace = workspace
        self._logo_timer: Timer | None = None
        self._logo_frame = 0
        self._compact_logo = True
        self._logo_focused = True
        self._mcp_spinner_timer: Timer | None = None
        self._mcp_spinner_index = 0

    def compose(self) -> ComposeResult:
        yield Static(COMPACT_LOGO, id="welcome-logo")
        yield Static("本地编码 Agent", id="welcome-subtitle")
        yield Static(self._context_content(), id="welcome-context")
        yield Static("", id="welcome-notice")

    def on_mount(self) -> None:
        if os.getenv("WINDCODE_ANIMATION") != "0" and "NO_COLOR" not in os.environ:
            self._logo_timer = self.set_interval(
                LOGO_FRAME_INTERVAL,
                self._tick_logo,
                pause=True,
            )
            self._sync_logo_timer()

    def on_show(self) -> None:
        self._update_logo()
        self._sync_logo_timer()

    def on_hide(self) -> None:
        if self._logo_timer is not None:
            self._logo_timer.pause()

    def on_unmount(self) -> None:
        if self._logo_timer is not None:
            self._logo_timer.stop()
        self.stop_mcp_loading()

    def set_logo_focused(self, focused: bool) -> None:
        self._logo_focused = focused
        self._sync_logo_timer()

    def set_context(
        self,
        *,
        model: str,
        permission: str,
        sandbox: bool,
        workspace: Path,
    ) -> None:
        self._model = model
        self._permission = permission
        self._sandbox = sandbox
        self._workspace = workspace
        if self.is_mounted:
            self.query_one("#welcome-context", Static).update(self._context_content())

    def show_notice(self, text: str, *, error: bool = False) -> None:
        notice = self.query_one("#welcome-notice", Static)
        notice.set_class(error, "welcome-notice-error")
        notice.update(f"{'错误' if error else '状态'} · {text}")

    def clear_notice(self) -> None:
        if self.is_mounted:
            notice = self.query_one("#welcome-notice", Static)
            notice.remove_class("welcome-notice-error")
            notice.update("")

    def start_mcp_loading(self) -> None:
        self.stop_mcp_loading()
        self._mcp_spinner_index = 0
        self._render_mcp_loading()
        self._mcp_spinner_timer = self.set_interval(0.08, self._tick_mcp_loading)

    def stop_mcp_loading(self) -> None:
        if self._mcp_spinner_timer is not None:
            self._mcp_spinner_timer.stop()
            self._mcp_spinner_timer = None

    def _tick_mcp_loading(self) -> None:
        self._mcp_spinner_index = (self._mcp_spinner_index + 1) % len(MCP_SPINNER_FRAMES)
        self._render_mcp_loading()

    def _render_mcp_loading(self) -> None:
        if not self.is_mounted:
            return
        frame = MCP_SPINNER_FRAMES[self._mcp_spinner_index]
        notice = self.query_one("#welcome-notice", Static)
        notice.remove_class("welcome-notice-error")
        notice.update(f"{frame} 正在加载 MCP 服务...")

    def on_resize(self, event: Resize) -> None:
        del event
        self._update_logo()

    def _sync_logo_timer(self) -> None:
        if self._logo_timer is not None:
            if self.display and self._logo_focused:
                self._logo_timer.resume()
            else:
                self._logo_timer.pause()

    def _tick_logo(self) -> None:
        if self.screen.is_current:
            self._update_logo(advance=True)

    def _update_logo(self, *, advance: bool = False) -> None:
        if not self.display:
            return
        content_shell = self.screen.query_one("#content-shell", Vertical)
        input_dock = content_shell.query_one("#input-dock")
        notice = self.query_one("#welcome-notice", Static)
        reserved_height = (
            input_dock.region.height + notice.region.height + notice.styles.margin.height
        )
        compact = (
            self.size.width < LOGO_WIDTH
            or content_shell.size.height < LOGO_HEIGHT + reserved_height
        )
        layout_changed = compact != self._compact_logo
        if not compact and advance:
            self._logo_frame = (self._logo_frame + 1) % LOGO_FRAME_COUNT
        if layout_changed or (advance and not compact):
            self._compact_logo = compact
            self.query_one("#welcome-logo", Static).update(
                COMPACT_LOGO if compact else logo_frame(self._logo_frame),
                layout=layout_changed,
            )

    def _context_content(self) -> RichText:
        context = RichText(justify="center")
        context.append(self._model, style="bold color(252)")
        context.append("  ·  ", style="color(240)")
        context.append(permission_label(self._permission), style=permission_style(self._permission))
        context.append("  ·  ", style="color(240)")
        context.append(f"沙箱{'开启' if self._sandbox else '关闭'}", style="color(246)")
        context.append("\n")
        context.append(str(self._workspace), style="color(242)")
        return context

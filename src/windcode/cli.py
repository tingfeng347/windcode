from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from windcode.config import AppConfig, ConfigError, PermissionMode, ensure_user_config, load_config


@dataclass(frozen=True, slots=True)
class CLIOptions:
    workspace: Path
    config_file: Path | None
    model: str | None
    resume_session: str | None
    permission_mode: PermissionMode | None
    sandbox_enabled: bool | None


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="windcode", description="Terminal coding agent")
    parser.add_argument("workspace", nargs="?", type=Path, default=Path.cwd())
    parser.add_argument("--config", type=Path, help="explicit TOML configuration file")
    parser.add_argument("--model", help="provider alias or model override")
    parser.add_argument("--resume", metavar="SESSION_ID", help="resume an existing session")
    parser.add_argument(
        "--permission-mode",
        choices=tuple(mode.value for mode in PermissionMode),
        help="initial permission mode",
    )
    parser.add_argument(
        "--sandbox",
        action=argparse.BooleanOptionalAction,
        default=None,
        help=("compatibility switch for workspace_write/danger_full_access sandbox presets"),
    )
    return parser


def parse_options(argv: Sequence[str] | None = None) -> CLIOptions:
    namespace = build_parser().parse_args(argv)
    raw_mode = namespace.permission_mode
    return CLIOptions(
        workspace=namespace.workspace.expanduser().resolve(),
        config_file=namespace.config,
        model=namespace.model,
        resume_session=namespace.resume,
        permission_mode=PermissionMode(raw_mode) if raw_mode is not None else None,
        sandbox_enabled=namespace.sandbox,
    )


def resolve_config(options: CLIOptions, *, tolerate_provider_errors: bool = False) -> AppConfig:
    overrides: dict[str, object] = {}
    if options.permission_mode is not None:
        overrides["permission"] = {"mode": options.permission_mode.value}
    if options.sandbox_enabled is not None:
        overrides["sandbox"] = {
            "preset": "workspace_write" if options.sandbox_enabled else "danger_full_access"
        }
    return load_config(
        options.workspace,
        explicit_file=options.config_file,
        overrides=overrides,
        tolerate_provider_errors=tolerate_provider_errors,
    )


def build_extensions_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="windcode extensions")
    parser.add_argument(
        "action", choices=("list", "inspect", "install", "enable", "disable", "reload", "trust")
    )
    parser.add_argument("target", nargs="?")
    parser.add_argument("--workspace", type=Path, default=Path.cwd())
    parser.add_argument("--config", type=Path)
    parser.add_argument("--enable", action="store_true", help="enable a plugin while installing")
    parser.add_argument("--untrust", action="store_true", help="remove workspace trust")
    parser.add_argument("--json", action="store_true", dest="json_output")
    return parser


def build_sandbox_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="windcode sandbox")
    parser.add_argument("action", choices=("setup",))
    parser.add_argument("--json", action="store_true", dest="json_output")
    return parser


def build_web_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="windcode web", description="Windcode Web workspace")
    parser.add_argument("workspace", nargs="?", type=Path, default=Path.cwd())
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--remote", action="store_true", help="enable remote/LAN token auth")
    parser.add_argument("--no-open", action="store_true", help="do not open the browser")
    return parser


def build_server_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="windcode server",
        description="Windcode headless Harness Server",
    )
    parser.add_argument("workspace", nargs="?", type=Path, default=Path.cwd())
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--remote", action="store_true", help="enable remote/LAN token auth")
    parser.add_argument("--token-create", metavar="NAME", help="create a named remote token")
    parser.add_argument("--token-list", action="store_true", help="list remote tokens")
    parser.add_argument("--token-revoke", metavar="ID", help="revoke a remote token by id")
    parser.add_argument("--pair", action="store_true", help="print a one-time pairing code")
    return parser


def build_run_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="windcode run",
        description="Run a headless one-shot agent task",
    )
    parser.add_argument("prompt", help="task prompt to execute")
    parser.add_argument("--workspace", type=Path, default=Path.cwd())
    parser.add_argument("--config", type=Path, help="explicit TOML configuration file")
    parser.add_argument("--model", help="provider alias or model override")
    parser.add_argument("--resume", metavar="SESSION_ID", help="resume an existing session")
    parser.add_argument(
        "--permission-mode",
        choices=tuple(mode.value for mode in PermissionMode),
        help="initial permission mode",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        dest="json_output",
        help="emit events as NDJSON lines",
    )
    return parser


def _run_web(argv: Sequence[str]) -> int:
    namespace = build_web_parser().parse_args(argv)
    workspace: Path = namespace.workspace.expanduser().resolve()
    if not workspace.is_dir():
        raise ConfigError(workspace, "workspace is not a directory")
    port = int(namespace.port)
    if not 1 <= port <= 65535:
        raise ConfigError("web port", "port must be between 1 and 65535")
    from windcode.web.server import run_web_server

    host = str(namespace.host)
    remote = bool(namespace.remote)
    if host == "127.0.0.1" and not remote:
        run_web_server(workspace, port=port, open_browser=not bool(namespace.no_open))
    else:
        run_web_server(
            workspace,
            host=host,
            port=port,
            open_browser=not bool(namespace.no_open),
            remote=remote,
        )
    return 0


def _run_server(argv: Sequence[str]) -> int:
    namespace = build_server_parser().parse_args(argv)
    from windcode.config import default_user_storage_root
    from windcode.web.auth import RemoteAuthStore, detect_lan_ip

    auth_store = RemoteAuthStore(default_user_storage_root() / "web" / "remote_auth.json")
    if namespace.token_create:
        record, plaintext = auth_store.create_token(str(namespace.token_create))
        print(json.dumps({"id": record.token_id, "name": record.name, "token": plaintext}))
        return 0
    if namespace.token_list:
        print(json.dumps([record.to_public_dict() for record in auth_store.list_tokens()]))
        return 0
    if namespace.token_revoke:
        if not auth_store.revoke_token(str(namespace.token_revoke)):
            raise ConfigError("token", f"unknown token id: {namespace.token_revoke}")
        print(json.dumps({"revoked": str(namespace.token_revoke)}))
        return 0
    if namespace.pair:
        challenge = auth_store.create_pairing_code()
        lan_ip = detect_lan_ip() or "127.0.0.1"
        print(
            json.dumps(
                {
                    "code": challenge.code,
                    "expires_at": challenge.expires_at.isoformat(),
                    "connect_url": f"http://{lan_ip}:{int(namespace.port)}/?pair={challenge.code}",
                }
            )
        )
        return 0

    workspace: Path = namespace.workspace.expanduser().resolve()
    if not workspace.is_dir():
        raise ConfigError(workspace, "workspace is not a directory")
    port = int(namespace.port)
    if not 1 <= port <= 65535:
        raise ConfigError("server port", "port must be between 1 and 65535")
    from windcode.web.server import run_web_server

    run_web_server(
        workspace,
        host=str(namespace.host),
        port=port,
        open_browser=False,
        remote=bool(namespace.remote),
    )
    return 0


async def _run_headless(argv: Sequence[str]) -> int:
    namespace = build_run_parser().parse_args(argv)
    workspace: Path = namespace.workspace.expanduser().resolve()
    if not workspace.is_dir():  # noqa: ASYNC240 - CLI startup check before event loop tasks
        raise ConfigError(workspace, "workspace is not a directory")
    options = CLIOptions(
        workspace=workspace,
        config_file=namespace.config,
        model=namespace.model,
        resume_session=namespace.resume,
        permission_mode=(
            PermissionMode(namespace.permission_mode)
            if namespace.permission_mode is not None
            else None
        ),
        sandbox_enabled=None,
    )
    config = resolve_config(options)
    from windcode.domain.events import (
        RunRequest,
        TextDeltaEvent,
        event_to_dict,
    )
    from windcode.sdk import Windcode

    async with Windcode.open(config, workspace=workspace) as client:
        handle = client.start_run(
            RunRequest(
                prompt=str(namespace.prompt),
                workspace=workspace,
                session_id=options.resume_session,
                model=options.model,
                permission_mode=(
                    None if options.permission_mode is None else options.permission_mode.value
                ),
            )
        )
        async for event in handle:
            if namespace.json_output:
                print(json.dumps(event_to_dict(event), ensure_ascii=False, default=str), flush=True)
            elif isinstance(event, TextDeltaEvent):
                print(event.text, end="", flush=True)
        result = await handle.result()
        if not namespace.json_output:
            print()
        return 0 if result.status == "completed" else 1


def build_desktop_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="windcode desktop", description="Windcode desktop application"
    )
    parser.add_argument("workspace", nargs="?", type=Path, default=Path.cwd())
    parser.add_argument("--width", type=int, default=1280, help="initial window width")
    parser.add_argument("--height", type=int, default=820, help="initial window height")
    return parser


def _run_desktop(argv: Sequence[str]) -> int:
    namespace = build_desktop_parser().parse_args(argv)
    workspace: Path = namespace.workspace.expanduser().resolve()
    if not workspace.is_dir():
        raise ConfigError(workspace, "workspace is not a directory")
    from windcode.desktop import launch_desktop

    return launch_desktop(workspace, width=int(namespace.width), height=int(namespace.height))


def _run_sandbox(argv: Sequence[str]) -> int:
    namespace = build_sandbox_parser().parse_args(argv)
    from windcode import sandbox

    result = sandbox.setup_windows_sandbox()
    if namespace.json_output:
        print(json.dumps(result, default=str, sort_keys=True))
    else:
        print(result)
    return 0


async def _run_extensions(argv: Sequence[str]) -> int:
    namespace = build_extensions_parser().parse_args(argv)
    workspace: Path = namespace.workspace.expanduser().resolve()
    if not workspace.is_dir():  # noqa: ASYNC240 - CLI setup happens before concurrent work
        raise ConfigError(workspace, "workspace is not a directory")
    config = load_config(workspace, explicit_file=namespace.config)
    from windcode.sdk import Windcode

    async with Windcode.open(config, workspace=workspace) as client:
        action = str(namespace.action)
        target = None if namespace.target is None else str(namespace.target)
        if action == "list":
            value: object = await client.list_extensions()
        elif action == "inspect":
            if target is None:
                raise ConfigError("extensions inspect", "TARGET is required")
            value = await client.inspect_extension(target)
        elif action == "install":
            if target is None:
                raise ConfigError("extensions install", "PATH is required")
            value = await client.install_extension(Path(target), enable=bool(namespace.enable))
        elif action in {"enable", "disable"}:
            if target is None:
                raise ConfigError(f"extensions {action}", "TARGET is required")
            value = await client.set_extension_enabled(target, action == "enable")
        elif action == "trust":
            trust_target = (
                workspace if target is None else Path(target).expanduser().resolve()  # noqa: ASYNC240
            )
            value = await client.trust_extension_workspace(
                trust_target, not bool(namespace.untrust)
            )
        else:
            value = await client.reload_extensions()
        if namespace.json_output:
            from dataclasses import asdict, is_dataclass

            payload = (
                [asdict(item) for item in value]
                if isinstance(value, tuple)
                else asdict(value)
                if is_dataclass(value)
                else value
            )
            print(json.dumps(payload, default=str, sort_keys=True))
        else:
            if isinstance(value, tuple):
                for item in value:
                    print(getattr(item, "capability_id", str(item)))
            else:
                print(value)
    return 0


def run(argv: Sequence[str] | None = None) -> int:
    arguments = tuple(sys.argv[1:] if argv is None else argv)
    if arguments and arguments[0] == "sandbox":
        try:
            return _run_sandbox(arguments[1:])
        except (OSError, RuntimeError, ValueError) as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 5
    if arguments and arguments[0] == "extensions":
        try:
            return asyncio.run(_run_extensions(arguments[1:]))
        except ConfigError as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 2
        except KeyError as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 3
        except ValueError as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 4
        except OSError as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 5
    if arguments and arguments[0] == "web":
        try:
            return _run_web(arguments[1:])
        except (ConfigError, OSError) as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 2
    if arguments and arguments[0] == "server":
        try:
            return _run_server(arguments[1:])
        except (ConfigError, OSError) as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 2
    if arguments and arguments[0] == "run":
        try:
            return asyncio.run(_run_headless(arguments[1:]))
        except ConfigError as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 2
        except (OSError, RuntimeError, ValueError) as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 4
    if arguments and arguments[0] == "desktop":
        try:
            return _run_desktop(arguments[1:])
        except (ConfigError, OSError, RuntimeError) as exc:
            print(f"windcode: {exc}", file=sys.stderr)
            return 2
    provider_startup_error: str | None = None
    try:
        options = parse_options(arguments)
        if not options.workspace.is_dir():
            raise ConfigError(options.workspace, "workspace is not a directory")
        write_config_file = options.config_file or ensure_user_config()
        try:
            config = resolve_config(options)
        except ConfigError as exc:
            config = resolve_config(options, tolerate_provider_errors=True)
            provider_startup_error = str(exc)
    except (ConfigError, OSError) as exc:
        print(f"windcode: {exc}", file=sys.stderr)
        return 2

    from windcode.tui import WindcodeApp

    app = WindcodeApp(
        config,
        workspace=options.workspace,
        model=options.model,
        session_id=options.resume_session,
        permission_mode=(
            options.permission_mode.value if options.permission_mode is not None else None
        ),
        config_file=write_config_file,
        provider_startup_error=provider_startup_error,
    )
    app.run()
    return 0


def main(argv: Sequence[str] | None = None) -> None:
    raise SystemExit(run(argv))

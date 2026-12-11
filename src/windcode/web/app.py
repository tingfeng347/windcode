# pyright: reportUnusedFunction=false

from __future__ import annotations

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.responses import Response

from windcode.config import default_user_storage_root
from windcode.providers.registry import ProviderConfigurationError
from windcode.version import VERSION
from windcode.web.auth import AccessControlMiddleware, RemoteAuthStore
from windcode.web.routes import (
    create_extensions_router,
    create_git_files_router,
    create_memory_router,
    create_remote_router,
    create_runs_router,
    create_sessions_router,
    create_traces_router,
    create_workspaces_router,
)
from windcode.web.runtime import WebRuntimeManager, WorkspaceStore
from windcode.web.ws import create_terminal_router, create_ws_router


def create_web_app(
    *,
    initial_workspace: Path | None = None,
    web_root: Path | None = None,
    state_root: Path | None = None,
    remote_enabled: bool = False,
) -> FastAPI:
    selected_web_root = web_root or default_user_storage_root() / "web"
    store = WorkspaceStore(selected_web_root / "workspaces.json")
    if initial_workspace is not None:
        store.add(initial_workspace)
    manager = WebRuntimeManager(store, state_root=state_root)
    auth_store = RemoteAuthStore(selected_web_root / "remote_auth.json", enabled=remote_enabled)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        app.state.runtime = manager
        app.state.auth_store = auth_store
        yield
        await manager.close()

    app = FastAPI(title="Windcode Harness Server", version=VERSION, lifespan=lifespan)
    app.state.runtime = manager
    app.state.auth_store = auth_store
    # Register AccessControl before CORS so CORSMiddleware stays outermost
    # and attaches loopback CORS headers to 401/403/404 responses as well.
    app.add_middleware(AccessControlMiddleware, auth_store=auth_store)
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$",
        allow_methods=["*"],
        allow_headers=["*"],
        allow_credentials=True,
    )

    @app.exception_handler(KeyError)
    async def key_error_handler(_request: Request, exc: KeyError) -> Response:
        return Response(str(exc), status_code=404)

    @app.exception_handler(ProviderConfigurationError)
    async def provider_error_handler(
        _request: Request, exc: ProviderConfigurationError
    ) -> Response:
        return Response(str(exc), status_code=409)

    @app.get("/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "version": VERSION,
            "mode": "remote" if auth_store.enabled else "local",
        }

    for router in (
        create_workspaces_router(),
        create_sessions_router(),
        create_runs_router(),
        create_git_files_router(),
        create_extensions_router(),
        create_memory_router(),
        create_traces_router(),
        create_remote_router(),
        create_ws_router(),
        create_terminal_router(),
    ):
        app.include_router(router)

    static_root = Path(__file__).with_name("static")
    if static_root.is_dir():
        assets = static_root / "assets"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def frontend(path: str) -> FileResponse:
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "API route not found")
            target = static_root / path
            if path and target.is_file() and target.resolve().is_relative_to(static_root.resolve()):
                return FileResponse(target)
            return FileResponse(static_root / "index.html")

    return app

# pyright: reportUnusedFunction=false

from __future__ import annotations

from dataclasses import replace
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request

from windcode.web.routes.schemas import (
    CapabilityStateRequest,
    CapabilityTrustRequest,
    FallbackRequest,
    McpRequest,
    PluginInstallRequest,
    ProviderRequest,
    SkillRootRequest,
    get_runtime_manager,
)
from windcode.web.runtime import json_value


def create_extensions_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/workspaces/{workspace_id}/providers")
    async def providers(workspace_id: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return json_value(runtime.require_providers().snapshot())

    @router.put("/api/v1/workspaces/{workspace_id}/providers/{alias}")
    async def save_provider(
        workspace_id: str, alias: str, body: ProviderRequest, request: Request
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        service = runtime.require_providers()
        draft = body.draft()
        if draft.alias != alias:
            raise HTTPException(400, "provider alias does not match path")
        existing = service.config.providers.get(alias)
        credential_id = draft.credential_id
        if credential_id in {None, alias}:
            credential_id = (
                existing.credential_id
                if existing is not None and existing.credential_id is not None
                else f"web.{workspace_id}.{alias}"
            )
        draft = replace(
            draft,
            credential_id=credential_id,
            editing_alias=alias if existing is not None else draft.editing_alias,
        )
        result = await service.save(draft)
        await runtime.events.publish(
            {
                "type": "provider.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"alias": alias, "action": "saved"},
            }
        )
        return json_value(result.health)

    @router.post("/api/v1/workspaces/{workspace_id}/providers/probe")
    async def probe_provider(workspace_id: str, body: ProviderRequest, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        service = runtime.require_providers()
        draft = body.draft()
        existing = service.config.providers.get(body.alias)
        if draft.credential_id in {None, body.alias}:
            draft = replace(
                draft,
                credential_id=(
                    existing.credential_id
                    if existing is not None and existing.credential_id is not None
                    else f"web.{workspace_id}.{body.alias}"
                ),
            )
        return json_value(await runtime.require_providers().probe(draft))

    @router.put("/api/v1/workspaces/{workspace_id}/provider-chain/fallback")
    async def fallback_providers(
        workspace_id: str, body: FallbackRequest, request: Request
    ) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        config = await runtime.require_providers().set_fallback_chain(body.aliases)
        await runtime.events.publish(
            {
                "type": "provider.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "fallback", "aliases": list(body.aliases)},
            }
        )
        return {"primary": config.primary_provider, "fallback": list(config.fallback_chain)}

    @router.post("/api/v1/workspaces/{workspace_id}/providers/{alias}/default")
    async def default_provider(workspace_id: str, alias: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_providers().set_default(alias)
        await runtime.events.publish(
            {
                "type": "provider.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"alias": alias, "action": "default"},
            }
        )
        return json_value(result.health)

    @router.delete("/api/v1/workspaces/{workspace_id}/providers/{alias}")
    async def delete_provider(workspace_id: str, alias: str, request: Request) -> dict[str, bool]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        await runtime.require_providers().delete(alias)
        await runtime.events.publish(
            {
                "type": "provider.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"alias": alias, "action": "deleted"},
            }
        )
        return {"ok": True}

    @router.delete("/api/v1/workspaces/{workspace_id}/providers/{alias}/credential")
    async def delete_provider_credential(workspace_id: str, alias: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        health = runtime.require_providers().delete_credential(alias)
        await runtime.events.publish(
            {
                "type": "provider.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"alias": alias, "action": "credential-deleted"},
            }
        )
        return json_value(health)

    @router.get("/api/v1/workspaces/{workspace_id}/extensions")
    async def extensions(workspace_id: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        return json_value(await runtime.require_client().list_extensions())

    @router.patch("/api/v1/workspaces/{workspace_id}/extensions/{capability_id:path}")
    async def set_extension(
        workspace_id: str,
        capability_id: str,
        body: CapabilityStateRequest,
        request: Request,
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().set_extension_enabled(capability_id, body.enabled)
        if result.reload_required:
            await runtime.require_client().reload_extensions()
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"capability_id": capability_id, "action": "state"},
            }
        )
        return json_value(result)

    @router.post("/api/v1/workspaces/{workspace_id}/extensions/{capability_id:path}/trust")
    async def trust_extension(
        workspace_id: str,
        capability_id: str,
        body: CapabilityTrustRequest,
        request: Request,
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().trust_extension_capability(
            capability_id, body.trusted, scope=body.scope
        )
        if result.reload_required:
            await runtime.require_client().reload_extensions()
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"capability_id": capability_id, "action": "trust"},
            }
        )
        return json_value(result)

    @router.post("/api/v1/workspaces/{workspace_id}/plugins/install")
    async def install_plugin(
        workspace_id: str, body: PluginInstallRequest, request: Request
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().install_extension(
            Path(body.path), enable=body.enable
        )
        await runtime.require_client().reload_extensions()
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "plugin-installed"},
            }
        )
        return json_value(result)

    @router.post("/api/v1/workspaces/{workspace_id}/skills/roots")
    async def add_skill_root(workspace_id: str, body: SkillRootRequest, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().add_skill_root(
            Path(body.path), config_file=runtime.config_file
        )
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "skill-root-added", "path": body.path},
            }
        )
        return json_value(result)

    @router.delete("/api/v1/workspaces/{workspace_id}/skills/roots")
    async def remove_skill_root(
        workspace_id: str, request: Request, path: Annotated[str, Query()]
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().remove_skill_root(
            Path(path), config_file=runtime.config_file
        )
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "skill-root-removed", "path": path},
            }
        )
        return json_value(result)

    @router.get("/api/v1/workspaces/{workspace_id}/mcp")
    async def mcp_servers(workspace_id: str, request: Request) -> dict[str, object]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        client = runtime.require_client()
        return {
            "servers": json_value(client.config.extensions.mcp_servers),
            "states": client.mcp_server_states(),
        }

    @router.put("/api/v1/workspaces/{workspace_id}/mcp/{server_id}")
    async def save_mcp(
        workspace_id: str, server_id: str, body: McpRequest, request: Request
    ) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().upsert_mcp_server(
            server_id, body.config(), config_file=runtime.config_file
        )
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "mcp-saved", "server_id": server_id},
            }
        )
        return json_value(result)

    @router.delete("/api/v1/workspaces/{workspace_id}/mcp/{server_id}")
    async def delete_mcp(workspace_id: str, server_id: str, request: Request) -> object:
        runtime = await get_runtime_manager(request).get(workspace_id)
        result = await runtime.require_client().remove_mcp_server(
            server_id, config_file=runtime.config_file
        )
        await runtime.events.publish(
            {
                "type": "extensions.changed",
                "workspace_id": workspace_id,
                "session_id": None,
                "run_id": None,
                "payload": {"action": "mcp-deleted", "server_id": server_id},
            }
        )
        return json_value(result)

    @router.post("/api/v1/workspaces/{workspace_id}/mcp/{server_id}/probe")
    async def probe_mcp(workspace_id: str, server_id: str, request: Request) -> dict[str, str]:
        runtime = await get_runtime_manager(request).get(workspace_id)
        try:
            state = await runtime.require_client().probe_mcp_server(server_id)
        except Exception as exc:
            raise HTTPException(502, str(exc)) from exc
        return {"state": state}

    return router

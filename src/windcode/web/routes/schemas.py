# pyright: reportUnusedFunction=false

from __future__ import annotations

from typing import Any, Literal, cast

from fastapi import Request
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from windcode.config import McpServerConfig, PermissionMode, ProviderProtocol
from windcode.extensions.models import ExtensionScope
from windcode.providers import ProviderDraft
from windcode.web.auth import RemoteAuthStore
from windcode.web.runtime import WebRuntimeManager


def get_runtime_manager(request: Request) -> WebRuntimeManager:
    return cast(WebRuntimeManager, request.app.state.runtime)


def get_auth_store(request: Request) -> RemoteAuthStore:
    return cast(RemoteAuthStore, request.app.state.auth_store)


def session_records_json(client: Any, session_id: str) -> list[dict[str, object]]:
    return [record.to_dict() for record in client.load_session_records(session_id)]


class WorkspaceRequest(BaseModel):
    path: str


class WorktreeCreateRequest(BaseModel):
    branch: str = Field(min_length=1)
    base_branch: str | None = None


class RunStartRequest(BaseModel):
    prompt: str = Field(min_length=1)
    session_id: str | None = None
    model: str | None = None
    permission_mode: PermissionMode | None = None


class SteerRequest(BaseModel):
    prompt: str = Field(min_length=1)
    mode: Literal["steer", "queue"] = "steer"
    model: str | None = None
    permission_mode: PermissionMode | None = None


class PermissionRequest(BaseModel):
    mode: PermissionMode


class ApprovalRequest(BaseModel):
    request_id: str
    decision: str


class UserAnswerRequest(BaseModel):
    request_id: str
    answers: dict[str, str]


class PlanDecisionRequest(BaseModel):
    request_id: str
    decision: Literal["approve", "revise", "reject"]
    target_mode: PermissionMode | None = None
    feedback: str | None = None


class ProviderRequest(BaseModel):
    alias: str
    protocol: ProviderProtocol
    model: str
    provider_id: str | None = None
    api_key_env: str | None = None
    credential_id: str | None = None
    base_url: str | None = None
    secret: str | None = None
    editing_alias: str | None = None

    def draft(self, *, default_credential_id: str | None = None) -> ProviderDraft:
        data = self.model_dump()
        if default_credential_id is not None and data["credential_id"] in {None, self.alias}:
            data["credential_id"] = default_credential_id
        return ProviderDraft(**data)


class FallbackRequest(BaseModel):
    aliases: tuple[str, ...]


class SkillRootRequest(BaseModel):
    path: str


class SkillInstallRequest(BaseModel):
    repo: str = Field(min_length=3)
    skill_id: str = Field(min_length=1)
    skill_path: str | None = None
    branch: str | None = None
    scope: Literal["project", "user"] = "project"
    description: str | None = None


class CapabilityStateRequest(BaseModel):
    enabled: bool


class CapabilityTrustRequest(BaseModel):
    trusted: bool
    scope: ExtensionScope | None = None


class PluginInstallRequest(BaseModel):
    path: str
    enable: bool = False


class McpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transport: Literal["stdio", "streamable_http"]
    enable: bool = True
    required: bool = False
    command: str | None = None
    args: tuple[str, ...] = ()
    cwd: str | None = None
    env: dict[str, dict[str, str]] = Field(default_factory=dict[str, dict[str, str]])
    url: str | None = None
    headers: dict[str, dict[str, str]] = Field(default_factory=dict[str, dict[str, str]])

    def config(self) -> McpServerConfig:
        raw: dict[str, object] = {
            "transport": self.transport,
            "enable": self.enable,
            "required": self.required,
        }
        if self.transport == "stdio":
            raw["command"] = self.command
            raw["args"] = self.args
            raw["env"] = self.env
            if self.cwd is not None and self.cwd.strip():
                raw["cwd"] = self.cwd.strip()
        else:
            raw["url"] = self.url
            raw["headers"] = self.headers
        return cast(McpServerConfig, TypeAdapter(McpServerConfig).validate_python(raw))

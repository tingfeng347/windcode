from __future__ import annotations

import asyncio
import json
from typing import Literal, cast

from pydantic import BaseModel, ConfigDict, Field

from windcode.domain.tools import ToolContext, ToolEffect, ToolResult


class SubmitPlanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=160)
    plan_markdown: str = Field(min_length=1)
    recommended_mode: Literal["default", "accept_edits"] = "accept_edits"


class SubmitPlanTool:
    name = "submit_plan"
    description = (
        "Submit a structured implementation plan for user review and approval before "
        "transitioning from plan mode to execution."
    )
    input_model = SubmitPlanInput
    effects = frozenset({ToolEffect.USER_INTERACTION})

    async def execute(self, context: ToolContext, arguments: BaseModel) -> ToolResult:
        parsed = cast(SubmitPlanInput, arguments)
        if context.submit_plan is None:
            return ToolResult(
                output="no plan review channel is available",
                is_error=True,
                data={"error": "plan_review_unavailable"},
            )
        if context.cancelled():
            raise asyncio.CancelledError
        payload = {
            "title": parsed.title,
            "plan_markdown": parsed.plan_markdown,
            "recommended_mode": parsed.recommended_mode,
        }
        response = await context.submit_plan(payload)
        if not isinstance(response, dict):
            return ToolResult(
                output="plan review channel returned an invalid response",
                is_error=True,
                data={"error": "invalid_plan_response"},
            )
        raw = cast(dict[object, object], response)
        data = {str(key): value for key, value in raw.items()}
        return ToolResult(
            output=json.dumps(data, ensure_ascii=False, sort_keys=True),
            data=data,
        )

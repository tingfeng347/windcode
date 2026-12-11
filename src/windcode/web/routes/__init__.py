from windcode.web.routes.extensions import create_extensions_router
from windcode.web.routes.git_files import create_git_files_router
from windcode.web.routes.memory import create_memory_router
from windcode.web.routes.remote import create_remote_router
from windcode.web.routes.runs import create_runs_router
from windcode.web.routes.sessions import create_sessions_router
from windcode.web.routes.traces import create_traces_router
from windcode.web.routes.workspaces import create_workspaces_router

__all__ = [
    "create_extensions_router",
    "create_git_files_router",
    "create_memory_router",
    "create_remote_router",
    "create_runs_router",
    "create_sessions_router",
    "create_traces_router",
    "create_workspaces_router",
]

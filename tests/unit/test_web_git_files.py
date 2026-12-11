# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false

import subprocess
from pathlib import Path

from fastapi.testclient import TestClient

from windcode.web.app import create_web_app


def _init_git(repo: Path) -> None:
    subprocess.run(("git", "init", "-b", "main"), cwd=repo, check=True, capture_output=True)
    subprocess.run(
        ("git", "config", "user.name", "Tester"), cwd=repo, check=True, capture_output=True
    )
    subprocess.run(
        ("git", "config", "user.email", "t@example.com"),
        cwd=repo,
        check=True,
        capture_output=True,
    )
    (repo / "src").mkdir()
    (repo / "src" / "main.py").write_text("print('v1')\n", encoding="utf-8")
    subprocess.run(("git", "add", "."), cwd=repo, check=True, capture_output=True)
    subprocess.run(("git", "commit", "-m", "init"), cwd=repo, check=True, capture_output=True)


def test_git_and_files_endpoints_and_path_traversal_guard(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    _init_git(repo)
    (repo / "src" / "main.py").write_text("print('v2')\n", encoding="utf-8")
    (repo / "extra.txt").write_text("untracked\n", encoding="utf-8")
    outside = tmp_path / "secret.txt"
    outside.write_text("top-secret", encoding="utf-8")

    app = create_web_app(
        initial_workspace=repo,
        web_root=tmp_path / "web",
        state_root=tmp_path / "state",
    )

    with TestClient(app) as client:
        wid = client.get("/api/v1/workspaces").json()["selected"]

        info = client.get(f"/api/v1/workspaces/{wid}/git/info").json()
        assert info["is_git"] is True
        assert info["branch"] == "main"
        assert info["dirty_count"] == 2

        changes = client.get(f"/api/v1/workspaces/{wid}/git/changes").json()["items"]
        paths = {item["path"] for item in changes}
        assert {"src/main.py", "extra.txt"} <= paths

        diff = client.get(
            f"/api/v1/workspaces/{wid}/git/diff", params={"path": "src/main.py"}
        ).json()
        assert diff["old_text"] == "print('v1')\n"
        assert diff["new_text"] == "print('v2')\n"

        tree = client.get(f"/api/v1/workspaces/{wid}/files/tree").json()["items"]
        assert {item["name"] for item in tree} >= {"src", "extra.txt"}

        content = client.get(
            f"/api/v1/workspaces/{wid}/files/content", params={"path": "src/main.py"}
        ).json()
        assert content["content"] == "print('v2')\n"

        search = client.get(f"/api/v1/workspaces/{wid}/files/search", params={"q": "main"}).json()[
            "items"
        ]
        assert search[0]["path"] == "src/main.py"

        # Path traversal attempts are rejected with 403.
        escape_read = client.get(
            f"/api/v1/workspaces/{wid}/files/content", params={"path": "../secret.txt"}
        )
        assert escape_read.status_code == 403

        # Revert restores tracked file cleanly.
        revert = client.post(f"/api/v1/workspaces/{wid}/git/revert", json={"path": "src/main.py"})
        assert revert.status_code == 200
        assert (repo / "src" / "main.py").read_text(encoding="utf-8") == "print('v1')\n"

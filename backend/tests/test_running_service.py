"""The real server process: it keeps data between restarts and refuses unsafe settings."""

import os
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx2 as httpx
from fastapi import FastAPI

from tests.conftest import API, PASSWORD, TEST_DATABASE_URL, skill

BACKEND = Path(__file__).parents[1]


def command(port: int) -> list[str]:
    server = [sys.executable, "-m", "uvicorn", "app.main:create_app", "--factory"]
    return [*server, "--port", str(port)]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@contextmanager
def running() -> Iterator[str]:
    port = free_port()
    env = {**os.environ, "PEERLOOM_DATABASE_URL": TEST_DATABASE_URL}
    process = subprocess.Popen(
        command(port), cwd=BACKEND, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
    )
    base = f"http://127.0.0.1:{port}"
    try:
        for _ in range(150):
            try:
                if httpx.get(f"{base}{API}/health").status_code == 200:
                    break
            except httpx.TransportError:
                time.sleep(0.1)
        else:
            raise AssertionError("The server did not start")
        yield base
    finally:
        process.terminate()
        process.communicate(timeout=10)


def test_a_profile_survives_a_restart(app: FastAPI) -> None:
    with running() as base, httpx.Client(base_url=base + API) as client:
        account = {"display_name": "Asha", "email": "asha@example.com", "password": PASSWORD}
        client.headers["X-CSRF-Token"] = client.post("/auth/register", json=account).json()[
            "csrf_token"
        ]
        me = f"/spaces/{client.post('/spaces', json={'name': 'Robotics'}).json()['id']}/me"
        level = {"skill_id": skill("SQL"), "direction": "teach", "level": 2}
        week = {"time_zone": "UTC", "slots": [{"weekday": 1, "start": "18:00", "end": "20:00"}]}
        assert client.post(f"{me}/skills", json=level).status_code == 201
        goal = {"text": "Teach a class", "skill_id": skill("SQL")}
        assert client.post(f"{me}/goals", json=goal).status_code == 201
        assert client.put(f"{me}/availability", json=week).status_code == 200
        paths = ["/me", "/spaces", me, f"{me}/skills", f"{me}/goals", f"{me}/availability"]
        before = [client.get(path).json() for path in paths]
        cookies = dict(client.cookies)

    with running() as base, httpx.Client(base_url=base + API, cookies=cookies) as client:
        assert [client.get(path).json() for path in paths] == before


def test_the_service_will_not_start_with_demo_mode_in_production() -> None:
    env = {
        **os.environ,
        "PEERLOOM_ENVIRONMENT": "production",
        "PEERLOOM_DEMO_MODE": "true",
        "PEERLOOM_DATABASE_URL": TEST_DATABASE_URL,
        "PEERLOOM_ALLOWED_ORIGINS": '["https://peerloom.example"]',
    }
    result = subprocess.run(
        command(free_port()), cwd=BACKEND, env=env, capture_output=True, text=True, timeout=30
    )
    assert result.returncode != 0
    assert "Demo mode cannot be used in production" in result.stderr


def test_every_module_can_be_the_first_to_load() -> None:
    """Modules that need each other can work in one order only. Tests load them in another."""
    names = ["app.main", "app.cli", "app.models"]
    names += [f"app.{path.parent.name}.service" for path in BACKEND.glob("app/*/service.py")]
    started = [
        (name, subprocess.Popen([sys.executable, "-c", f"import {name}"], cwd=BACKEND))
        for name in names
    ]
    assert [name for name, process in started if process.wait(timeout=60)] == []

"""Criterion C3: everything that Phase 4 promised is still in the API."""

import json
from pathlib import Path
from typing import Any

PATH = Path(__file__).parents[2] / "docs/api"


def load(name: str) -> dict[str, Any]:
    result: dict[str, Any] = json.loads((PATH / name).read_text("utf-8"))
    return result


def required(schema: dict[str, Any]) -> set[str]:
    return set(schema.get("required", []))


def test_nothing_from_phase_4_was_removed() -> None:
    old, new = load("openapi-phase4.json"), load("openapi.json")
    for path, methods in old["paths"].items():
        for method, operation in methods.items():
            now = new["paths"][path][method]
            assert set(operation["responses"]) <= set(now["responses"]), path
            before = {p["name"] for p in operation.get("parameters", [])}
            assert before <= {p["name"] for p in now.get("parameters", [])}, path
            added = [p for p in now.get("parameters", []) if p["name"] not in before]
            assert not [p for p in added if p.get("required")], path
    inputs = {n for n in old["components"]["schemas"] if n.endswith(("In", "Patch", "Body"))}
    assert len(inputs) > 15
    for name, schema in old["components"]["schemas"].items():
        now = new["components"]["schemas"][name]
        fields = schema.get("properties", {})
        assert set(fields) <= set(now.get("properties", {})), name
        if name in inputs:
            assert required(now) <= required(schema), name
        else:
            assert required(schema) <= required(now), name

import re
from pathlib import Path

import pytest

from execution.engine import execute_graph, validate_graph
from models.graph import GraphEdge, GraphNode
from services.node_registry import NodeRegistry


@pytest.mark.asyncio
async def test_first_quickstart_graph_runs_without_keys() -> None:
    readme = (Path(__file__).parents[2] / "README.md").read_text(encoding="utf-8")
    quickstart = readme.split("## Quickstart", 1)[1].split("\n## ", 1)[0]
    catalog = {d["displayName"]: d for d in NodeRegistry().get_all().values()}
    # Ignore navigation paths like Settings → Storage.
    chains = (path.split("→") for path in re.findall(r"\*\*([^*]*→[^*]*)\*\*", quickstart))
    labels = next(chain for chain in chains if chain[0].strip() in catalog)
    definitions = [catalog[label.strip()] for label in labels]
    nodes = [GraphNode(id=d["id"], definitionId=d["id"]) for d in definitions]
    nodes[0].params["value"] = "Hello, Nebula!"
    edges = [
        GraphEdge(id=f"{a['id']}-{b['id']}", source=a["id"], target=b["id"],
                  sourceHandle=a["outputPorts"][0]["id"], targetHandle=b["inputPorts"][0]["id"])
        for a, b in zip(definitions, definitions[1:])
    ]
    assert validate_graph(nodes, edges, api_keys={}) == []

    outputs = {}

    async def emit(event) -> None:
        if event.type == "executed":
            outputs[event.node_id] = event.outputs

    await execute_graph(nodes, edges, api_keys={}, handler_registry={}, emit=emit)
    assert outputs["preview"]["input"]["value"] == "Hello, Nebula!"

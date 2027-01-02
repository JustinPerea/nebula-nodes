"""A wire can carry several files. Count them before contacting any provider."""
from unittest.mock import AsyncMock

import pytest

from execution import engine, maker_routes
from models.graph import GraphEdge, GraphNode
from tests.test_flux3_nodes import REGISTRY
from tests.test_route_clients import KEYS, local_png, node, ports, quick  # noqa: F401


@pytest.mark.asyncio
@pytest.mark.parametrize("model,port,media,limit", [
    ("kling-v4-image", "images", "image", 10),
    ("kling-v4-5-preview", "reference_images", "image", 9),
    ("kling-v4", "reference_videos", "video", 5),
])
@pytest.mark.parametrize("excess", [1, 0])
async def test_array_builder_and_reroute_count_actual_files(model, port, media, limit, excess, local_png):
    def wire(source, output, target, handle):
        return GraphEdge(id=f"{source}-{target}", source=source, sourceHandle=output, target=target, targetHandle=handle)

    nodes = [GraphNode(id="p", definitionId="text-input", params={"value": "Sunrise"}),
             GraphNode(id="array", definitionId="array-builder"), GraphNode(id="wire", definitionId="reroute"),
             GraphNode(id="model", definitionId=model, params={"_provider": "fal"})]
    edges = [wire("p", "text", "model", "prompt"), wire("array", "array", "wire", "input"),
             wire("wire", "output", "model", port)]
    for i in range(limit + excess):
        name = f"file{i}"
        nodes.append(GraphNode(id=name, definitionId=f"{media}-input", params={"filePath": local_png}))
        edges.append(wire(name, media, "array", f"item{i + 1}") if i < 8 else wire(name, media, "model", port))
    assert engine.validate_graph(nodes, edges, dict(KEYS)) == []
    # The client would upload files immediately. A refusal must precede it.
    upload = AsyncMock(return_value={})
    handler = maker_routes.multi_route({"fal": upload})
    emit = AsyncMock()
    await engine.execute_graph(nodes, edges, dict(KEYS), {model: handler}, emit)
    if excess:
        upload.assert_not_called()
        assert any(f"up to {limit}" in str(call) for call in emit.call_args_list)
    else:
        upload.assert_awaited_once()
        assert len(upload.await_args.args[1][port].value) == limit


@pytest.mark.asyncio
async def test_each_curated_route_checks_every_multiple_file_port_before_its_client():
    for model, definition in REGISTRY.items():
        if not model.startswith(("kling-v4", "flux-3-1-", "ideogram-4-6", "happy-wan")):
            continue
        for field in definition["inputPorts"]:
            if not field.get("multiple"):
                continue
            limit = field["maxConnections"]
            for route in definition["routes"]:
                upload = AsyncMock()
                handler = maker_routes.multi_route({route["id"]: upload})
                inputs = ports(**{field["id"]: ["file"] * (limit + 1)})
                with pytest.raises(ValueError, match=f"up to {limit}"):
                    await handler(node(model, _provider=route["id"]), inputs, dict(KEYS))
                upload.assert_not_called()

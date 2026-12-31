"""SVG Rasterize is local, including its Cairo loader on macOS."""
from __future__ import annotations

import os
from pathlib import Path

import pytest
from PIL import Image

from execution.engine import _svg_dimension, execute_graph, validate_graph
from models.graph import GraphEdge, GraphNode
from services import cairo_loader


def test_homebrew_search_path_is_local_and_idempotent(tmp_path, monkeypatch):
    monkeypatch.setattr(cairo_loader, "_HOMEBREW_LIBS", (tmp_path, tmp_path / "absent"))
    monkeypatch.setattr(cairo_loader.sys, "platform", "darwin")
    monkeypatch.setenv("DYLD_FALLBACK_LIBRARY_PATH", "/existing")
    cairo_loader.configure_cairo()
    assert os.environ["DYLD_FALLBACK_LIBRARY_PATH"] == "/existing"
    (tmp_path / "libcairo.2.dylib").touch()
    cairo_loader.configure_cairo()
    cairo_loader.configure_cairo()
    assert os.environ["DYLD_FALLBACK_LIBRARY_PATH"] == f"/existing:{tmp_path}"


@pytest.mark.parametrize("value", [-1, 0, 8193, 0.5, 3.5, True, "1.1", None, "nan", float("inf")])
def test_dimensions_are_bounded_whole_pixels(value):
    with pytest.raises(ValueError, match="8192"):
        _svg_dimension(value)
    assert _svg_dimension("8192") == 8192
    assert _svg_dimension(1) == 1


async def _rasterize(width=48, height=32):
    events = []

    async def emit(event):
        events.append(event)

    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"><rect width="3" height="2" fill="blue"/></svg>'
    async def fake_svg(node, inputs, keys):
        return {"svg": {"type": "SVG", "value": svg}}

    nodes = [
        GraphNode(id="prompt", definitionId="text-input", params={"value": "blue rectangle"}),
        GraphNode(id="source", definitionId="quiver-arrow-generate"),
        GraphNode(id="output", definitionId="svg-rasterize", params={"width": width, "height": height}),
    ]
    edges = [
        GraphEdge(id="p", source="prompt", sourceHandle="text", target="source", targetHandle="prompt"),
        GraphEdge(id="link", source="source", sourceHandle="svg", target="output", targetHandle="svg"),
    ]
    keys = {"QUIVER_API_KEY": "demo-only"}
    if height == 32:
        assert not validate_graph(nodes, edges, keys)
    await execute_graph(nodes, edges, keys, {"quiver-arrow-generate": fake_svg}, emit)
    return next(e for e in events if e.type in {"error", "executed"} and e.node_id == "output")


@pytest.mark.asyncio
async def test_rasterizer_pixels():
    event = await _rasterize()
    assert event.type == "executed", event
    with Image.open(Path(event.outputs["image"]["value"])) as image:
        assert image.size == (48, 32)
        assert image.convert("RGB").getpixel((24, 16)) == (0, 0, 255)


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [OSError, ImportError])
async def test_cairo_loader_failure_is_actionable(monkeypatch, error):
    def unavailable():
        raise error("library unavailable")

    monkeypatch.setattr(cairo_loader, "load_cairosvg", unavailable)
    event = await _rasterize()
    assert event.type == "error" and "Install Cairo" in event.person
    assert "scripts/setup.sh" in event.error
    assert "8,192" in (await _rasterize(height=8193)).person

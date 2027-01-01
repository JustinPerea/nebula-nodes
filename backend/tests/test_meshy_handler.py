"""Tests for backend/handlers/meshy.py.

Focused on the params introduced in the 2026-06-03 audit follow-up:
- nano-banana-2 / gpt-image-2 ai_model values forwarded by text-to-image and
  image-to-image handlers.
- hd_texture, image_enhancement, remove_lighting forwarded by multi-image-to-3d
  (generic spread) and by text-to-3d (REFINE_KEYS list).
- symmetry_mode still forwarded by multi-image-to-3d despite being deprecated
  (no-op on the API side; kept for graph backwards-compatibility).

Result media downloads are patched on ``handlers.meshy``; the production path
uses the shared IP-pinned output downloader.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch, MagicMock

import pytest
import respx
from httpx import Response

from commons import net
from handlers.meshy import (
    _poll_meshy_task,
    handle_meshy_image_to_3d,
    handle_meshy_image_to_image,
    handle_meshy_multi_image_to_3d,
    handle_meshy_text_to_3d,
    handle_meshy_text_to_image,
)
from models.graph import GraphNode, PortValueDict
from services import output
from tests.media_delivery import mock_delivery_routes


# ---------- helpers ----------


def _node(definition_id: str, params: dict[str, Any] | None = None) -> GraphNode:
    return GraphNode(id="n1", definitionId=definition_id, params=params or {})


def _port(value: Any) -> PortValueDict:
    return PortValueDict(type="Text", value=value)


def _image_list_port(values: list[str]) -> PortValueDict:
    return PortValueDict(type="Image", value=values)


FAKE_API_KEY = {"MESHY_API_KEY": "test-key-123"}

# A minimal PNG data-URI (base64 of a 1×1 white PNG)
_TINY_PNG_DATA_URI = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)

# Fake Meshy API responses
_SUBMIT_RESP = {"result": "task-abc-123"}
_POLL_SUCCEEDED_IMAGE = {
    "status": "SUCCEEDED",
    "image_urls": ["https://cdn.meshy.ai/img/result.png"],
}
_POLL_SUCCEEDED_MESH = {
    "status": "SUCCEEDED",
    "model_urls": {"glb": "https://cdn.meshy.ai/models/result.glb"},
}


# ---------- text-to-image: ai_model forwarding ----------


@pytest.mark.asyncio
@respx.mock
async def test_text_to_image_nano_banana_2(tmp_path):
    """nano-banana-2 ai_model value is forwarded to the Meshy API."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/text-to-image").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/text-to-image/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_IMAGE)
    )
    respx.get("https://cdn.meshy.ai/img/result.png").mock(
        return_value=Response(200, content=b"\x89PNG\r\n")
    )

    with (
        patch("handlers.meshy.get_run_dir", return_value=tmp_path),
        patch("handlers.meshy.download_run_media", new_callable=AsyncMock,
              return_value=tmp_path / "out.png") as download,
    ):
        await handle_meshy_text_to_image(
            node=_node("meshy-text-to-image", {"ai_model": "nano-banana-2"}),
            inputs={"prompt": _port("a dragon")},
            api_keys=FAKE_API_KEY,
        )

    assert captured["body"]["ai_model"] == "nano-banana-2"
    download.assert_awaited_once_with(
        _POLL_SUCCEEDED_IMAGE["image_urls"][0], "Image", tmp_path, max_bytes=20_000_000
    )


@pytest.mark.asyncio
@respx.mock
async def test_text_to_image_gpt_image_2(tmp_path):
    """gpt-image-2 ai_model value is forwarded to the Meshy API."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/text-to-image").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/text-to-image/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_IMAGE)
    )
    respx.get("https://cdn.meshy.ai/img/result.png").mock(
        return_value=Response(200, content=b"\x89PNG\r\n")
    )

    with (
        patch("handlers.meshy.get_run_dir", return_value=tmp_path),
        patch("handlers.meshy.download_run_media", new_callable=AsyncMock,
              return_value=tmp_path / "out.png"),
    ):
        await handle_meshy_text_to_image(
            node=_node("meshy-text-to-image", {"ai_model": "gpt-image-2"}),
            inputs={"prompt": _port("a castle")},
            api_keys=FAKE_API_KEY,
        )

    assert captured["body"]["ai_model"] == "gpt-image-2"


# ---------- image-to-image: ai_model forwarding ----------


@pytest.mark.asyncio
@respx.mock
async def test_image_to_image_nano_banana_2(tmp_path):
    """nano-banana-2 ai_model value is forwarded by handle_meshy_image_to_image."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/image-to-image").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/image-to-image/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_IMAGE)
    )
    respx.get("https://cdn.meshy.ai/img/result.png").mock(
        return_value=Response(200, content=b"\x89PNG\r\n")
    )

    with (
        patch("handlers.meshy.get_run_dir", return_value=tmp_path),
        patch("handlers.meshy.download_run_media", new_callable=AsyncMock,
              return_value=tmp_path / "out.png"),
    ):
        await handle_meshy_image_to_image(
            node=_node("meshy-image-to-image", {"ai_model": "nano-banana-2"}),
            inputs={
                "prompt": _port("a dragon"),
                "images": _image_list_port([_TINY_PNG_DATA_URI]),
            },
            api_keys=FAKE_API_KEY,
        )

    assert captured["body"]["ai_model"] == "nano-banana-2"


@pytest.mark.asyncio
@respx.mock
async def test_image_to_image_gpt_image_2(tmp_path):
    """gpt-image-2 ai_model value is forwarded by handle_meshy_image_to_image."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/image-to-image").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/image-to-image/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_IMAGE)
    )
    respx.get("https://cdn.meshy.ai/img/result.png").mock(
        return_value=Response(200, content=b"\x89PNG\r\n")
    )

    with (
        patch("handlers.meshy.get_run_dir", return_value=tmp_path),
        patch("handlers.meshy.download_run_media", new_callable=AsyncMock,
              return_value=tmp_path / "out.png"),
    ):
        await handle_meshy_image_to_image(
            node=_node("meshy-image-to-image", {"ai_model": "gpt-image-2"}),
            inputs={
                "prompt": _port("a castle"),
                "images": _image_list_port([_TINY_PNG_DATA_URI]),
            },
            api_keys=FAKE_API_KEY,
        )

    assert captured["body"]["ai_model"] == "gpt-image-2"


@pytest.mark.asyncio
@respx.mock
@pytest.mark.parametrize("case", ["private", "rebound", "private_redirect", "oversize"])
async def test_meshy_result_download_refuses_unsafe_targets_and_oversize(
    tmp_path, monkeypatch, case
):
    """The handler's real result path uses the per-hop pinned bounded fetcher."""
    mock_delivery_routes(monkeypatch)
    result_url = (
        "https://127.0.0.1/private.png"
        if case == "private"
        else _POLL_SUCCEEDED_IMAGE["image_urls"][0]
    )
    respx.post("https://api.meshy.ai/openapi/v1/text-to-image").respond(
        202, json=_SUBMIT_RESP
    )
    respx.get(
        "https://api.meshy.ai/openapi/v1/text-to-image/task-abc-123"
    ).respond(200, json={"status": "SUCCEEDED", "image_urls": [result_url]})

    if case == "rebound":
        public = ipaddress.ip_address("93.184.216.34")

        def resolver(host, _port):
            if host == "cdn.meshy.ai":
                return ipaddress.ip_address("10.0.0.7")
            return net.parse_literal_host(host) or public

        monkeypatch.setattr(net, "resolve_pinned", resolver)
    elif case == "private_redirect":
        respx.get(result_url).respond(
            302, headers={"location": "https://169.254.169.254/private.png"}
        )
    elif case == "oversize":
        respx.get(result_url).respond(
            200,
            content=b"x",
            headers={"content-length": str(20_000_001), "content-type": "image/png"},
        )

    monkeypatch.setattr(output, "OUTPUT_ROOT", tmp_path)
    monkeypatch.setattr("handlers.meshy.get_run_dir", lambda: tmp_path)
    with pytest.raises(RuntimeError, match="public HTTPS|download limit"):
        await handle_meshy_text_to_image(
            node=_node("meshy-text-to-image"),
            inputs={"prompt": _port("a dragon")},
            api_keys=FAKE_API_KEY,
        )
    assert not list(tmp_path.iterdir())


# ---------- multi-image-to-3d: meshy-6 params forwarded via generic spread ----------


@pytest.mark.asyncio
@respx.mock
async def test_multi_image_to_3d_meshy6_params_forwarded(tmp_path):
    """hd_texture, image_enhancement, remove_lighting all appear in the request body."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/multi-image-to-3d").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/multi-image-to-3d/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )

    with (
        patch("services.output.get_run_dir", return_value=tmp_path),
        patch(
            "services.output.save_mesh_from_url",
            new_callable=AsyncMock,
            return_value=tmp_path / "result.glb",
        ),
    ):
        await handle_meshy_multi_image_to_3d(
            node=_node(
                "meshy-multi-image-to-3d",
                {
                    "ai_model": "meshy-6",
                    "hd_texture": True,
                    "image_enhancement": True,
                    "remove_lighting": False,
                },
            ),
            inputs={"images": _image_list_port([_TINY_PNG_DATA_URI])},
            api_keys=FAKE_API_KEY,
        )

    body = captured["body"]
    assert body["hd_texture"] is True, "hd_texture must be forwarded"
    assert body["image_enhancement"] is True, "image_enhancement must be forwarded"
    assert body["remove_lighting"] is False, "remove_lighting must be forwarded"
    assert body["ai_model"] == "meshy-6"


@pytest.mark.asyncio
@respx.mock
async def test_multi_image_to_3d_symmetry_mode_still_forwarded(tmp_path):
    """symmetry_mode is deprecated (no-op) but still forwarded for backwards-compatibility."""
    captured: dict[str, Any] = {}

    def _capture_request(request, *args, **kwargs):
        captured["body"] = json.loads(request.content)
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/multi-image-to-3d").mock(
        side_effect=_capture_request
    )
    respx.get("https://api.meshy.ai/openapi/v1/multi-image-to-3d/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )

    with (
        patch("services.output.get_run_dir", return_value=tmp_path),
        patch(
            "services.output.save_mesh_from_url",
            new_callable=AsyncMock,
            return_value=tmp_path / "result.glb",
        ),
    ):
        await handle_meshy_multi_image_to_3d(
            node=_node(
                "meshy-multi-image-to-3d",
                {"symmetry_mode": "on"},
            ),
            inputs={"images": _image_list_port([_TINY_PNG_DATA_URI])},
            api_keys=FAKE_API_KEY,
        )

    # symmetry_mode is deprecated but still forwarded (no-op on Meshy side)
    assert captured["body"].get("symmetry_mode") == "on"


# ---------- text-to-3d: hd_texture in REFINE_KEYS ----------


@pytest.mark.asyncio
@respx.mock
async def test_text_to_3d_hd_texture_in_refine_body(tmp_path):
    """hd_texture appears in the refine task body but not the preview body when mode=full."""
    preview_submit_body: dict[str, Any] = {}
    refine_submit_body: dict[str, Any] = {}
    call_count = 0

    def _capture_submit(request, *args, **kwargs):
        nonlocal call_count
        body = json.loads(request.content)
        if call_count == 0:
            preview_submit_body.update(body)
            call_count += 1
            return Response(202, json={"result": "preview-task-id"})
        else:
            refine_submit_body.update(body)
            call_count += 1
            return Response(202, json={"result": "refine-task-id"})

    respx.post("https://api.meshy.ai/openapi/v2/text-to-3d").mock(
        side_effect=_capture_submit
    )
    respx.get("https://api.meshy.ai/openapi/v2/text-to-3d/preview-task-id").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )
    respx.get("https://api.meshy.ai/openapi/v2/text-to-3d/refine-task-id").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )

    with (
        patch("services.output.get_run_dir", return_value=tmp_path),
        patch(
            "services.output.save_mesh_from_url",
            new_callable=AsyncMock,
            return_value=tmp_path / "result.glb",
        ),
    ):
        await handle_meshy_text_to_3d(
            node=_node(
                "meshy-text-to-3d",
                {
                    "mode": "full",
                    "hd_texture": True,
                    "remove_lighting": True,
                    "ai_model": "meshy-6",
                },
            ),
            inputs={"prompt": _port("a knight")},
            api_keys=FAKE_API_KEY,
        )

    # hd_texture must NOT appear in the preview body (not in PREVIEW_KEYS)
    assert "hd_texture" not in preview_submit_body, (
        "hd_texture must not be sent in the preview request"
    )
    # hd_texture MUST appear in the refine body (added to REFINE_KEYS)
    assert refine_submit_body.get("hd_texture") is True, (
        "hd_texture must be forwarded in the refine request"
    )
    assert refine_submit_body.get("remove_lighting") is True


@pytest.mark.asyncio
async def test_poll_meshy_task_propagates_cancel_to_provider() -> None:
    """When the poll is cancelled, the in-flight Meshy task is DELETE'd upstream (so it
    stops on Meshy instead of running to completion), then CancelledError re-raises."""
    poll_url = "https://api.meshy.ai/openapi/v2/text-to-3d/task-abc"

    mock_client = AsyncMock()

    with patch("handlers.meshy.schedule_detached_cancel") as mock_sched, \
         patch("handlers.meshy.asyncio.sleep", new=AsyncMock(side_effect=asyncio.CancelledError())):
        with pytest.raises(asyncio.CancelledError):
            await _poll_meshy_task(mock_client, "meshy-key", poll_url, AsyncMock(), "node-1")

    mock_sched.assert_called_once()


@pytest.mark.asyncio
@respx.mock
async def test_image_to_3d_uses_cancel_aware_poll_path() -> None:
    """The single-image handler must share the same provider-cancel contract as
    every other Meshy task instead of polling in an unprotected duplicate loop."""
    respx.post("https://api.meshy.ai/openapi/v1/image-to-3d").mock(
        return_value=Response(202, json=_SUBMIT_RESP)
    )

    with (
        patch("handlers.meshy.schedule_detached_cancel") as mock_sched,
        patch(
            "handlers.meshy.asyncio.sleep",
            new=AsyncMock(side_effect=asyncio.CancelledError()),
        ),
    ):
        with pytest.raises(asyncio.CancelledError):
            await handle_meshy_image_to_3d(
                node=_node("meshy-image-to-3d"),
                inputs={"image": _port(_TINY_PNG_DATA_URI)},
                api_keys=FAKE_API_KEY,
            )

    mock_sched.assert_called_once()


@pytest.mark.asyncio
async def test_poll_meshy_task_treats_canceled_as_terminal_failure() -> None:
    mock_client = AsyncMock()
    mock_client.get.return_value = Response(
        200,
        json={"status": "CANCELED", "task_error": {"message": "stopped"}},
    )

    with patch("handlers.meshy.asyncio.sleep", new=AsyncMock()):
        with pytest.raises(RuntimeError, match="Meshy task canceled: stopped"):
            await _poll_meshy_task(
                mock_client,
                "meshy-key",
                "https://api.meshy.ai/openapi/v1/image-to-3d/task-abc",
                AsyncMock(),
                "node-1",
            )

    mock_client.get.assert_awaited_once()


# ---------- smart topology (Meshy T2), the replacement for lowpoly ----------


def _mesh_patches(tmp_path):
    return (
        patch("services.output.get_run_dir", return_value=tmp_path),
        patch("services.output.save_mesh_from_url", new_callable=AsyncMock, return_value=tmp_path / "r.glb"),
        patch("handlers.meshy.asyncio.sleep", new_callable=AsyncMock),
    )


@pytest.mark.asyncio
@respx.mock
async def test_text_to_3d_smart_topology_sends_meshy_t2_and_refine_inherits_it(tmp_path):
    bodies: list[dict[str, Any]] = []

    def _submit(request, *args, **kwargs):
        bodies.append(json.loads(request.content))
        return Response(202, json={"result": f"task-{len(bodies)}"})

    respx.post("https://api.meshy.ai/openapi/v2/text-to-3d").mock(side_effect=_submit)
    respx.get(url__regex=r"https://api.meshy.ai/openapi/v2/text-to-3d/task-\d").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )
    run_dir, save, sleep = _mesh_patches(tmp_path)
    with run_dir, save, sleep:
        await handle_meshy_text_to_3d(
            node=_node("meshy-text-to-3d", {
                "mode": "full", "model_type": "smart-topology", "ai_model": "latest",
                "topology": "triangle", "target_polycount": 8000,
            }),
            inputs={"prompt": _port("a crate")},
            api_keys=FAKE_API_KEY,
        )

    preview, refine = bodies
    assert preview["model_type"] == "smart-topology"
    assert preview["ai_model"] == "meshy-t2"
    assert preview["target_polycount"] == 8000
    assert refine["mode"] == "refine"
    assert "ai_model" not in refine


@pytest.mark.asyncio
@respx.mock
async def test_image_to_3d_smart_topology_drops_unsupported_image_flags(tmp_path):
    captured: dict[str, Any] = {}

    def _submit(request, *args, **kwargs):
        captured.update(json.loads(request.content))
        return Response(202, json=_SUBMIT_RESP)

    respx.post("https://api.meshy.ai/openapi/v1/image-to-3d").mock(side_effect=_submit)
    respx.get("https://api.meshy.ai/openapi/v1/image-to-3d/task-abc-123").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )
    run_dir, save, sleep = _mesh_patches(tmp_path)
    with run_dir, save, sleep:
        await handle_meshy_image_to_3d(
            node=_node("meshy-image-to-3d", {
                "model_type": "smart-topology", "ai_model": "meshy-6",
                "image_enhancement": True, "remove_lighting": True, "target_polycount": 15000,
            }),
            inputs={"image": PortValueDict(type="Image", value=_TINY_PNG_DATA_URI)},
            api_keys=FAKE_API_KEY,
        )

    assert captured["ai_model"] == "meshy-t2"
    assert "image_enhancement" not in captured
    assert "remove_lighting" not in captured


@pytest.mark.asyncio
@pytest.mark.parametrize("params, message", [
    ({"topology": "quad"}, "triangles only"),
    ({"target_polycount": 30000}, "at most 15,000"),
])
@respx.mock
async def test_smart_topology_rejects_what_meshy_t2_cannot_make(params, message):
    route = respx.post("https://api.meshy.ai/openapi/v1/image-to-3d")
    with pytest.raises(ValueError, match=message):
        await handle_meshy_image_to_3d(
            node=_node("meshy-image-to-3d", {"model_type": "smart-topology", **params}),
            inputs={"image": PortValueDict(type="Image", value=_TINY_PNG_DATA_URI)},
            api_keys=FAKE_API_KEY,
        )
    assert not route.called


@pytest.mark.asyncio
@respx.mock
async def test_text_to_3d_forwards_seed_on_the_preview(tmp_path):
    """Meshy's TextTo3DRequest takes ``seed`` (https://docs.meshy.ai/openapi.yaml); refine doesn't."""
    bodies: list[dict[str, Any]] = []

    def _submit(request, *args, **kwargs):
        bodies.append(json.loads(request.content))
        return Response(202, json={"result": f"task-{len(bodies)}"})

    respx.post("https://api.meshy.ai/openapi/v2/text-to-3d").mock(side_effect=_submit)
    respx.get(url__regex=r"https://api.meshy.ai/openapi/v2/text-to-3d/task-\d").mock(
        return_value=Response(200, json=_POLL_SUCCEEDED_MESH)
    )
    run_dir, save, sleep = _mesh_patches(tmp_path)
    with run_dir, save, sleep:
        await handle_meshy_text_to_3d(
            node=_node("meshy-text-to-3d", {"mode": "full", "seed": 42}),
            inputs={"prompt": _port("a crate")},
            api_keys=FAKE_API_KEY,
        )
    preview, refine = bodies
    assert preview["seed"] == 42
    assert "seed" not in refine


def test_seed_is_offered_on_both_text_to_3d_routes():
    from services.node_registry import NodeRegistry

    definition = NodeRegistry().get_all()["meshy-text-to-3d"]
    assert "seed" in {p["key"] for p in definition["sharedParams"]}
    assert "seed" not in {p["key"] for p in definition.get("falParams") or []}


@pytest.mark.parametrize("definition_id, expected", [
    ("meshy-text-to-3d", ["latest", "meshy-6", "meshy-6-lite", "meshy-7.1", "meshy-7.5"]),
    ("meshy-image-to-3d", ["latest", "meshy-6", "meshy-6-lite", "meshy-7.1", "meshy-7.5"]),
    ("meshy-multi-image-to-3d", ["latest", "meshy-6", "meshy-6-lite", "meshy-7.1", "meshy-7.5"]),
    # Retexture's newest is meshy-7 and it rejects meshy-7.1 (https://docs.meshy.ai/llms.txt).
    ("meshy-retexture", ["latest", "meshy-6", "meshy-6-lite", "meshy-7"]),
])
def test_ai_model_options_follow_meshys_enum_per_endpoint(definition_id, expected):
    from services.node_registry import NodeRegistry

    definition = NodeRegistry().get_all()[definition_id]
    params = [p for group in ("params", "directParams") for p in definition.get(group) or []]
    ai_model = next(p for p in params if p["key"] == "ai_model")
    assert [o["value"] for o in ai_model["options"]] == expected
    assert ai_model["default"] == "latest"


@pytest.mark.asyncio
@respx.mock
async def test_meshy_6_lite_refuses_4k_textures():
    route = respx.post("https://api.meshy.ai/openapi/v1/image-to-3d")
    with pytest.raises(ValueError, match="2K textures only"):
        await handle_meshy_image_to_3d(
            node=_node("meshy-image-to-3d", {"ai_model": "meshy-6-lite", "hd_texture": True}),
            inputs={"image": PortValueDict(type="Image", value=_TINY_PNG_DATA_URI)},
            api_keys=FAKE_API_KEY,
        )
    assert not route.called


@pytest.mark.asyncio
@pytest.mark.parametrize("params, message", [
    ({"topology": "quad"}, "triangles only"),
    ({"target_polycount": 30000}, "at most 15,000"),
])
async def test_smart_topology_on_the_fal_route_is_checked_before_it_bills(params, message):
    from execution.sync_runner import get_handler_registry

    async def emit(_event) -> None:
        pass

    with patch("handlers.fal_universal.handle_fal_universal", new_callable=AsyncMock) as fal, \
            pytest.raises(ValueError, match=message):
        handler = get_handler_registry(emit=emit)["meshy-text-to-3d"]
        await handler(
            _node("meshy-text-to-3d", {"model_type": "smart-topology", **params}),
            {"prompt": _port("a crate")},
            {"FAL_KEY": "fal-test"},
        )
    fal.assert_not_called()

"""Runway nodes with only a model set, as the CLI and agents save them."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from handlers import google_gemini, runway
from models.graph import GraphNode, PortValueDict

KEY = {"RUNWAY_API_KEY": "fixture"}
PROMPT = {"prompt": PortValueDict(type="Text", value="a lighthouse at dusk, waves below")}
IMAGE = {"image": PortValueDict(type="Image", value="https://example.com/a.png")}


async def _sent(handler, definition_id: str, params: dict, inputs: dict) -> dict:
    submit = AsyncMock(side_effect=RuntimeError("stop before the network"))
    with patch.object(runway, "async_poll_execute", submit), \
            patch.object(runway, "_resolve_image", AsyncMock(return_value="https://example.com/a.png")):
        with pytest.raises(RuntimeError, match="stop before the network"):
            await handler(GraphNode(id="n", definitionId=definition_id, params=params), inputs, KEY)
    return submit.call_args.kwargs["submit_body"]


@pytest.mark.asyncio
@pytest.mark.parametrize("model", sorted(runway.RUNWAY_IMAGE_MODELS))
async def test_an_image_node_with_only_a_model_gets_a_size_it_takes(model):
    spec = runway.RUNWAY_IMAGE_MODELS[model]
    images = {"images": PortValueDict(type="Image", value=["https://example.com/a.png"])} if spec["refs_min"] else {}
    body = await _sent(runway.handle_runway_image, "runway-image", {"model": model}, {**PROMPT, **images})
    assert body["ratio"] in spec["ratios"]
    width, height = map(int, body["ratio"].split(":"))
    assert 1.6 < width / height < 1.9, "the node's default is wide"


@pytest.mark.asyncio
@pytest.mark.parametrize("model", sorted(runway.RUNWAY_VIDEO_MODELS))
async def test_a_video_node_with_only_a_model_gets_a_size_it_takes(model):
    spec = runway.RUNWAY_VIDEO_MODELS[model]
    duration = {} if 5 in spec["durations"] else {"duration": spec["durations"][0]}
    if spec["t2v_ratios"]:
        body = await _sent(runway.handle_runway_video, "runway-video", {"model": model, **duration}, PROMPT)
        assert body["ratio"] in spec["t2v_ratios"]
    if spec["i2v_ratios"]:
        body = await _sent(runway.handle_runway_video, "runway-video", {"model": model, **duration}, {**PROMPT, **IMAGE})
        assert body["ratio"] in spec["i2v_ratios"]


@pytest.mark.asyncio
async def test_a_size_the_person_picked_is_never_swapped():
    node = GraphNode(id="n", definitionId="runway-image", params={"model": "nano_banana_3", "ratio": "1360:768"})
    with pytest.raises(ValueError, match="isn't available for Nano Banana 3"):
        await runway.handle_runway_image(node, PROMPT, KEY)


@pytest.mark.asyncio
async def test_muse_video_with_an_image_says_it_takes_text_only():
    node = GraphNode(id="n", definitionId="runway-video", params={"model": "muse_video_2"})
    with pytest.raises(ValueError, match="Muse Video 2 makes video from text only. Disconnect the image"):
        await runway.handle_runway_video(node, {**PROMPT, **IMAGE}, KEY)


@pytest.mark.asyncio
@pytest.mark.parametrize("model, sent", [("gemini-embedding-001", True), ("gemini-embedding-2", False)])
async def test_embedding_2_gets_no_task_type(model, sent):
    client = AsyncMock()
    client.__aenter__.return_value = client
    client.post.side_effect = RuntimeError("stop before the network")
    node = GraphNode(id="n", definitionId="gemini-embeddings", params={"model": model, "taskType": "CLUSTERING"})
    with patch.object(google_gemini.httpx, "AsyncClient", return_value=client), pytest.raises(RuntimeError):
        await google_gemini.handle_gemini_embeddings(
            node, {"text": PortValueDict(type="Text", value="hello")}, {"GOOGLE_API_KEY": "fixture"})
    assert ("taskType" in client.post.call_args.kwargs["json"]) is sent


def test_agents_are_told_the_real_version():
    from services.acp_session import CLIENT_INFO
    from services.app_version import APP_VERSION

    assert CLIENT_INFO["version"] == APP_VERSION

"""The last reference must pass before the first is read or uploaded."""
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest

from execution import route_clients
from services import input_sizes
from tests.test_flux3_nodes import fal_hosts
from tests.test_route_clients import KEYS, local_png, node, ports, quick, registry_handler  # noqa: F401


@pytest.mark.parametrize("port,limit", [("reference_images", 20), ("reference_audios", 20), ("reference_videos", 50)])
def test_bfl_checks_all_sizes_before_encoding_any_reference(local_png, monkeypatch, port, limit):
    encode = Mock(return_value="data:image/png;base64,AA==")
    monkeypatch.setattr(route_clients, "media_url", encode)
    with open(local_png, "r+b") as file:
        file.truncate(limit * 1024 * 1024 + 1)
        inputs = ports(prompt="A boat", **{port: ["https://example.test/first", local_png]})
        with pytest.raises(ValueError, match=f"{limit} MB"):
            route_clients.bfl_body("flux-3.1-video", {}, inputs)
        encode.assert_not_called()
        file.truncate(limit * 1024 * 1024)
        assert len(route_clients.bfl_body("flux-3.1-video", {}, inputs)["references"]) == 2


def test_inline_limits_count_decoded_bytes_without_padding():
    assert route_clients._data_uri_bytes("data:audio/wav;base64,AQ==") == 1
    assert route_clients._data_uri_bytes("data:video/mp4;base64,AQI=") == 2


def setup(monkeypatch, local_png):
    def probe(path, entries, deadline):
        if path.suffix == ".wav":
            return {"streams": [{"codec_type": "audio", "duration": path.stem}]}
        seconds, fps, width, height = path.stem.split("-") if path.parent == Path(local_png).parent else (1, 5, 700, 700)
        return {"streams": [{"codec_type": "video", "avg_frame_rate": fps, "width": width,
                             "height": height}], "format": {"duration": seconds}}

    hosts = fal_hosts(monkeypatch, True)
    upload = AsyncMock(return_value="https://example.test/media")
    monkeypatch.setattr(route_clients, "_upload_to_fal", upload)
    monkeypatch.setattr(input_sizes, "_ffprobe", probe)

    def clip(name):
        path = Path(local_png).with_name(name)
        path.write_bytes(b"clip")
        return str(path)

    return hosts, upload, clip


@pytest.mark.asyncio
@pytest.mark.parametrize("model,task,seconds,fps,audio,issue", [
    ("kling-v4", "", [1], 5, [], "3 to 30"),
    ("kling-v4-flash", "", [2.99], 30, [], "3 to 20"),
    ("kling-v4", "", [3], 5, [], "fps"),
    ("kling-v4-flash", "", [10, 11], 30, [], "20 seconds total"),
    ("kling-v4", "", [16, 16], 30, [], "30 seconds total"),
    ("kling-v4-flash", "source", [15, 6], 30, [], "20 seconds total"),
    ("happy-wan", "generate", [1], 5, [], "2 to 45"),
    ("happy-wan-prime", "generate", [2], 5, [], "fps"),
    ("happy-wan", "generate", [2], 61, [], "fps"),
    ("happy-wan-prime", "generate", [23, 23], 30, [], "45 seconds total"),
    ("happy-wan", "edit", [31, 15], 30, [], "45 seconds total"),
    ("happy-wan-prime", "extend", [20, 26], 30, [], "45 seconds total"),
    ("happy-wan", "generate", [2], 30, [1], "2 to 45"),
    ("happy-wan-prime", "edit", [5], 30, [25, 25], "45 seconds total"),
])
async def test_fal_checks_every_clip_and_the_combined_length_before_upload(
        local_png, monkeypatch, model, task, seconds, fps, audio, issue):
    hosts, upload, clip = setup(monkeypatch, local_png)
    videos = [clip(f"{s}-{fps}-1280-720.mp4") for s in seconds]
    media = {}
    if audio:
        media["reference_audios"] = [clip(f"{s}.wav") for s in audio]
    if task == "source":
        media["edit_video"] = videos.pop(0)
    params = {"task": task} if model.startswith("happy") else {}
    with pytest.raises(ValueError, match=issue):
        await registry_handler(model)(node(model, _provider="fal", **params),
                                      ports(prompt="A boat", reference_videos=videos, **media), dict(KEYS))
    upload.assert_not_called()
    assert not hosts.requests


@pytest.mark.asyncio
async def test_totals_are_separate_and_unknown_urls_are_not_probed(local_png, monkeypatch):
    hosts, upload, clip = setup(monkeypatch, local_png)
    media = {"reference_videos": [clip("45-24-1280-720.mp4"), "https://example.test/clip"],
             "reference_audios": [clip("45.wav")]}
    await registry_handler("happy-wan")(node("happy-wan", _provider="fal"),
                                        ports(prompt="A boat", **media), dict(KEYS))
    assert upload.await_count == 2 and hosts.requests


@pytest.mark.asyncio
@pytest.mark.parametrize("source,issue", [
    ("data:video/mp4;base64,AQID", "3 to 30"),
    ("3-24-600-720.mp4", "700"),
    ("3-24-2400-720.mp4", "aspect ratio"),
])
async def test_kling_checks_inline_clips_and_frame_size(local_png, monkeypatch, source, issue):
    hosts, upload, clip = setup(monkeypatch, local_png)
    value = source if source.startswith("data:") else clip(source)
    with pytest.raises(ValueError, match=issue):
        await registry_handler("kling-v4")(node("kling-v4", _provider="fal"),
                                           ports(prompt="A boat", reference_videos=[value]), dict(KEYS))
    assert not hosts.requests
    upload.assert_not_called()

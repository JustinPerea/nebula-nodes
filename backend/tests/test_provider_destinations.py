"""Credentialed API destinations stay separate from uncredentialed media downloads."""
import ipaddress
from io import BytesIO

import httpx
import pytest
import respx
from fastapi import HTTPException

from commons import net
from execution.stream_runner import StreamConfig, _persist_final_image, _recover_fal_image
from handlers.fal_universal import _fal_queue_run, handle_fal_universal
from models.graph import GraphNode
from routes import replicate_proxy
from services import output
from services.public_url import download_public_media


@pytest.mark.asyncio
@pytest.mark.parametrize("field", ["owner", "name"])
@pytest.mark.parametrize("value", ["", ".", "..", "has space", "has?query", "#frag", "a/b", "a%2Fb", "a" * 129])
async def test_replicate_identifier_checked_before_credentials(monkeypatch, field, value):
    monkeypatch.setattr(replicate_proxy, "load_settings", lambda: pytest.fail("read credentials"))
    params = {"owner": "team", "name": "test-v1.2", field: value}
    with pytest.raises(HTTPException) as exc:
        await replicate_proxy.get_model_schema(**params)
    assert exc.value.status_code == 400


@pytest.mark.asyncio
async def test_replicate_rejects_invalid_version_id(monkeypatch):
    monkeypatch.setattr(replicate_proxy, "load_settings", lambda: {"apiKeys": {"REPLICATE_API_TOKEN": "demo"}})
    with respx.mock as router:
        router.get("https://api.replicate.com/v1/models/team/test-v1.2").respond(
            200, json={"latest_version": {"id": "bad/id"}})
        with pytest.raises(HTTPException) as exc:
            await replicate_proxy.get_model_schema("team", "test-v1.2")
        assert exc.value.status_code == 502
        assert len(router.calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("endpoint", ["owner", "owner/../model", "owner//model", "/owner/model",
                                      "owner/model?x", "https://example.test/model", ["owner/model"]])
async def test_fal_endpoint_checked_before_submit(endpoint):
    node = GraphNode(id="job", definitionId="fal-universal", params={"endpoint_id": endpoint})
    with respx.mock as router:
        with pytest.raises(ValueError, match="endpoint"):
            await handle_fal_universal(node, {}, {"FAL_KEY": "demo"})
        with pytest.raises(ValueError, match="endpoint"):
            await _fal_queue_run(endpoint, {}, "demo", None, "job")
        assert not router.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("field,value", [
    ("status_url", "http://queue.fal.run/status"),
    ("response_url", "https://queue.fal.run.example.test/result"),
    ("cancel_url", "https://queue.fal.run@example.test/cancel"),
    ("response_url", "https://queue.fal.run:8443/result"),
    ("request_id", "invalid/id"),
])
async def test_queue_links_checked_before_any_poll(field, value):
    endpoint = "fal-ai/test/subpath"
    node = GraphNode(id="job", definitionId="fal-universal", params={"endpoint_id": endpoint})
    with respx.mock as router:
        router.post(f"https://queue.fal.run/{endpoint}").respond(200, json={"request_id": "job1", field: value})
        with pytest.raises(RuntimeError, match="invalid job"):
            await handle_fal_universal(node, {}, {"FAL_KEY": "demo"})
        with pytest.raises(RuntimeError, match="invalid job"):
            await _fal_queue_run(endpoint, {}, "demo", None, "job")
        assert len(router.calls) == 2


@pytest.mark.asyncio
async def test_stream_recovery_validates_response_link(tmp_path):
    base = "https://queue.fal.run/owner/model"
    config = StreamConfig(url=f"{base}/stream", headers={"Authorization": "Key demo"})
    with respx.mock as router:
        router.get(f"{base}/requests/job1/status").respond(
            200, json={"status": "COMPLETED", "response_url": "https://example.test/result"})
        async with httpx.AsyncClient() as client:
            with pytest.raises(RuntimeError, match="invalid job"):
                await _recover_fal_image(client, config, "job1", tmp_path, "job", max_polls=1, poll_interval=0)
        assert len(router.calls) == 1


@pytest.mark.asyncio
async def test_download_pins_each_host_and_omits_provider_headers(monkeypatch):
    addresses = {"media.example.test": "93.184.216.34", "cdn.example.test": "93.184.216.35"}
    monkeypatch.setattr(net, "resolve_pinned", lambda host, port: ipaddress.ip_address(addresses[host]))
    with respx.mock as router:
        router.get("https://93.184.216.34/a").respond(302, headers={"Location": "https://cdn.example.test/b"})
        router.get("https://93.184.216.35/b").respond(200, content=b"image", headers={"content-type": "image/png"})
        sink = BytesIO()
        assert await download_public_media("https://media.example.test/a", sink, max_bytes=5) == "image/png"
        assert sink.getvalue() == b"image"
        for call, host in zip(router.calls, addresses, strict=True):
            assert call.request.headers["host"] == host
            assert call.request.extensions["sni_hostname"] == host
            assert "authorization" not in call.request.headers


@pytest.mark.asyncio
@pytest.mark.parametrize("url", ["http://93.184.216.34/a", "https://127.0.0.1/file", "https://[::1]/a"])
async def test_remote_media_downloads_block_nonpublic_destinations(tmp_path, url):
    with respx.mock as router:
        for save in (output.save_video_from_url, output.save_mesh_from_url):
            with pytest.raises(RuntimeError, match="public HTTPS"):
                await save(url, tmp_path)
        with pytest.raises(RuntimeError, match="public HTTPS"):
            await _persist_final_image(url, tmp_path, "image")
        assert not router.calls
        assert not list(tmp_path.iterdir())


@pytest.mark.asyncio
async def test_private_redirect_never_writes_an_output(tmp_path):
    url = "https://93.184.216.34/image"
    with respx.mock as router:
        router.get(url).respond(307, headers={"Location": "https://127.0.0.1/image"})
        with pytest.raises(RuntimeError, match="public HTTPS"):
            await output.materialize_media_value(url, "Image", tmp_path)
        assert len(router.calls) == 1
    assert not list(tmp_path.iterdir())


@pytest.mark.asyncio
@pytest.mark.parametrize("declared", [True, False])
async def test_oversize_download_discards_partial_file(monkeypatch, tmp_path, declared):
    class Chunks(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"abc"
            yield b"de"

    url = "https://93.184.216.34/file"
    monkeypatch.setitem(output.MAX_DOWNLOAD_BYTES, "Video", 4)
    with respx.mock as router:
        router.get(url).mock(return_value=httpx.Response(
            200, headers={"content-length": "5"} if declared else {}, stream=Chunks()))
        with pytest.raises(RuntimeError, match="download limit"):
            await output.save_video_from_url(url, tmp_path)
        assert not list(tmp_path.iterdir())


@pytest.mark.asyncio
@pytest.mark.parametrize("provider,host,path,header", [
    ("replicate", "files.replicate.delivery", "/file", "authorization"),
    ("google-files", "generativelanguage.googleapis.com", "/v1beta/files/clip:download", "x-goog-api-key"),
    ("openrouter", "openrouter.ai", "/api/v1/videos/job/content", "authorization"),
    ("gcs", "storage.googleapis.com", "/storage/v1/b/bucket/o/object", "authorization"),
    ("elevenlabs", "api.elevenlabs.io", "/v1/dubbing/job/audio/fr", "xi-api-key"),
])
async def test_only_the_original_delivery_service_gets_credentials(monkeypatch, provider, host, path, header):
    addresses = {host: "93.184.216.34", "cdn.example.test": "93.184.216.35"}
    monkeypatch.setattr(net, "resolve_pinned", lambda name, port: ipaddress.ip_address(addresses[name]))
    with respx.mock as router:
        first = router.get("https://93.184.216.34" + path).respond(
            302, headers={"Location": "https://cdn.example.test/file"})
        cdn = router.get("https://93.184.216.35/file").respond(200, content=b"data")
        for name, resource in ((host, path), ("cdn.example.test", "/file")):
            stream = BytesIO()
            await download_public_media(f"https://{name}{resource}", stream, max_bytes=4, auth=(provider, "synthetic"))
            assert stream.getvalue() == b"data"
        assert "synthetic" in first.calls[0].request.headers[header]
        assert len(cdn.calls) == 2
        for call in cdn.calls:
            assert call.request.extensions["sni_hostname"] == "cdn.example.test"
            assert not {"authorization", "x-goog-api-key", "xi-api-key"}.intersection(call.request.headers)


@pytest.mark.asyncio
@pytest.mark.parametrize("handler,kind", [
    ("grok", "Video"), ("ideogram", "Image"), ("runway", "Audio"), ("replicate", "Image"),
])
@pytest.mark.parametrize("declared", [True, False])
async def test_provider_results_use_the_transfer_budget(monkeypatch, tmp_path, handler, kind, declared):
    from handlers import grok_video, ideogram, replicate_model, runway

    class Chunks(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"123"
            yield b"45"

    for module in (output, grok_video, ideogram, runway):
        monkeypatch.setattr(module, "get_run_dir", lambda: tmp_path)
    monkeypatch.setitem(output.MAX_DOWNLOAD_BYTES, kind, 4)
    monkeypatch.setattr(grok_video, "POLL_INTERVAL", 0)
    monkeypatch.setattr(net, "resolve_pinned", lambda host, port: ipaddress.ip_address("93.184.216.34"))
    url = "https://replicate.delivery/file" if handler == "replicate" else "https://cdn.example.test/file"
    with respx.mock as router:
        if handler == "grok":
            router.post(grok_video.ENDPOINTS["generations"]).respond(200, json={"request_id": "clip"})
            router.get(grok_video.XAI_API_BASE + "/videos/clip").respond(
                200, json={"status": "done", "video": {"url": url}})
        file = router.get("https://93.184.216.34/file").mock(return_value=httpx.Response(
            200, headers={"content-length": "5"} if declared else {}, stream=Chunks()))
        with pytest.raises(RuntimeError, match="download limit"):
            if handler == "grok":
                await grok_video.run_xai_video(node_id="clip", api_key="test", endpoint="generations", body={})
            elif handler == "ideogram":
                await ideogram._save_first_image({"data": [{"url": url}]})
            elif handler == "runway":
                await runway._save_audio_from_url(url)
            else:
                await replicate_model._save_output("test", url, "Image")
        assert ("authorization" in file.calls[0].request.headers) == (handler == "replicate")
        assert not list(tmp_path.iterdir())


@pytest.mark.asyncio
@pytest.mark.parametrize("auth", [None, ("replicate", "test")])
async def test_delivery_refusal_keeps_the_status_out_of_account_diagnostics(tmp_path, monkeypatch, auth):
    from execution.person_line import api_status, person_line

    monkeypatch.setattr(net, "resolve_pinned", lambda *_: ipaddress.ip_address("93.184.216.34"))
    with respx.mock as router:
        router.get("https://93.184.216.34/file").respond(403)
        with pytest.raises(RuntimeError, match=r"download failed \(HTTP 403\)") as caught:
            await output.download_run_media("https://replicate.delivery/file", "Image", tmp_path, auth=auth)
    assert api_status(caught.value) is None
    assert "link may have expired" in person_line(caught.value)
    assert not list(tmp_path.iterdir())


@pytest.mark.asyncio
async def test_cancelled_download_removes_partial_file(tmp_path):
    import asyncio

    class Interrupted(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"first"
            raise asyncio.CancelledError

    with respx.mock as router:
        url = "https://93.184.216.34/audio"
        router.get(url).mock(return_value=httpx.Response(200, stream=Interrupted()))
        with pytest.raises(asyncio.CancelledError):
            await output.download_run_media(url, "Audio", tmp_path)
        assert not list(tmp_path.iterdir())

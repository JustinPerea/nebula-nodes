"""Exercise the export boundary with mocked media and a disposable Node worker."""
import asyncio
import json
import shutil
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from routes import render_exports
from services import output, remotion_media, remotion_render


def _manifest(src, component="ImageAssetNode"):
    return {"graph": {"nodes": [], "edges": []}, "timeline": [
        {"componentType": component, "props": {"src": src}},
    ]}


def _gltf_manifest(src):
    return {"graph": {"nodes": [], "edges": []}, "timeline": [
        {"componentType": "IsometricBlock", "props": {"geometry": "gltf", "gltfUrl": src}},
    ]}


def _glb(document, binary=None):
    payload = json.dumps(document, separators=(",", ":")).encode()
    payload += b" " * (-len(payload) % 4)
    chunks = len(payload).to_bytes(4, "little") + b"JSON" + payload
    if binary is not None:
        binary += b"\0" * (-len(binary) % 4)
        chunks += len(binary).to_bytes(4, "little") + b"BIN\0" + binary
    return b"glTF" + (2).to_bytes(4, "little") + (12 + len(chunks)).to_bytes(4, "little") + chunks


@pytest.mark.parametrize("src", ["http://example.test/i", "https://127.0.0.1/i", "file:///tmp/image.png",
                                  "https://[::1]/i", "data:text/html,hello", "relative.png",
                                  "data:image/png;base64,", "data:image/png,", 7])
def test_route_rejects_bad_media_before_job(monkeypatch, src):
    app = FastAPI()
    app.include_router(render_exports.router)
    start = Mock()
    monkeypatch.setattr(render_exports.render_job_manager, "start", start)
    with TestClient(app) as client:
        response = client.post("/api/remotion-render", json={"manifest": _manifest(src)})
        assert response.status_code == 400
        assert "HTTPS" in response.json()["detail"]
        start.assert_not_called()


@pytest.mark.parametrize("src", [
    "http://example.test/model.glb",
    "https://127.0.0.1/model.glb",
    "https://example.test/model.gltf",
    "data:model/gltf-binary;base64,Z2xURg==",
    "/tmp/model.glb",
])
def test_route_rejects_unsafe_or_non_glb_models_before_job(monkeypatch, src):
    app = FastAPI()
    app.include_router(render_exports.router)
    start = Mock()
    monkeypatch.setattr(render_exports.render_job_manager, "start", start)
    with TestClient(app) as client:
        response = client.post("/api/remotion-render", json={"manifest": _gltf_manifest(src)})
    assert response.status_code == 400
    assert ".glb" in response.json()["detail"]
    start.assert_not_called()


@pytest.mark.asyncio
async def test_local_glb_is_verified_staged_and_rewritten(tmp_path, monkeypatch):
    root = tmp_path / "outputs"
    root.mkdir()
    monkeypatch.setattr(output, "OUTPUT_ROOT", root)
    glb = _glb({
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": 4}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 4}],
        "images": [{"bufferView": 0, "mimeType": "image/png"}],
    }, b"\x89PNG")
    (root / "model.glb").write_bytes(glb)
    manifest = _gltf_manifest("/api/outputs/model.glb")
    media_dir = tmp_path / "media"
    media_dir.mkdir()

    await remotion_media.validate_render_sources(manifest)
    staged = await remotion_media.stage_render_media(manifest, media_dir)

    assert manifest["timeline"][0]["props"]["gltfUrl"] == "/api/outputs/model.glb"
    assert staged["timeline"][0]["props"]["gltfUrl"] == "media-0.glb"
    assert (media_dir / "media-0.glb").read_bytes() == glb


def _invalid_glbs():
    valid = _glb({"asset": {"version": "2.0"}})
    wrong_version = bytearray(valid)
    wrong_version[4:8] = (1).to_bytes(4, "little")
    wrong_length = bytearray(valid)
    wrong_length[8:12] = (len(valid) + 4).to_bytes(4, "little")
    bad_bounds = bytearray(valid)
    bad_bounds[12:16] = (len(valid)).to_bytes(4, "little")
    return [
        b"glTF",
        bytes(wrong_version),
        bytes(wrong_length),
        bytes(bad_bounds),
        _glb({
            "asset": {"version": "2.0"},
            "buffers": [{"byteLength": 4, "uri": "https://private.example/buffer.bin"}],
        }),
        _glb({
            "asset": {"version": "2.0"},
            "images": [{"uri": "https://private.example/texture.png"}],
        }),
        _glb({
            "asset": {"version": "2.0"},
            "extensionsUsed": ["KHR_draco_mesh_compression"],
        }),
        _glb({
            "asset": {"version": "2.0"},
            "materials": [{
                "extensions": {"EXT_example": {"uri": "https://private.example/data.bin"}},
            }],
        }),
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("glb", _invalid_glbs())
async def test_invalid_remote_glb_is_rejected_before_chromium_starts(tmp_path, monkeypatch, glb):
    async def invalid_glb(_url, stream, *, max_bytes):
        assert max_bytes <= remotion_media.MAX_GLB_BYTES
        stream.write(glb)
        return "model/gltf-binary"

    spawn = AsyncMock(side_effect=AssertionError("Chromium worker must not start"))
    monkeypatch.setattr(remotion_media, "download_public_media", invalid_glb)
    monkeypatch.setattr(remotion_render, "_spawn_subprocess", spawn)

    with pytest.raises(ValueError) as caught:
        await remotion_render.render_remotion_manifest(
            _gltf_manifest("https://assets.example.test/model.glb"),
            output_dir=tmp_path / "out",
        )
    assert "glb" in str(caught.value).lower()
    spawn.assert_not_awaited()


@pytest.mark.asyncio
async def test_download_once_per_source_and_render_only_staged_names(tmp_path, monkeypatch):
    root = tmp_path / "outputs"
    root.mkdir()
    monkeypatch.setattr(output, "OUTPUT_ROOT", root)
    (root / "a.png").write_bytes(b"local")
    src = "https://93.184.216.34/remote"
    manifest = _manifest(src)
    for other in (src, "/api/outputs/a.png", "data:image/png;base64,aW1hZ2U="):
        manifest["timeline"].extend(_manifest(other)["timeline"])
    await remotion_media.validate_render_sources(manifest)
    with respx.mock as router:
        router.get(src).respond(200, content=b"remote", headers={"content-type": "image/png"})
        staged = await remotion_media.stage_render_media(manifest, tmp_path)
        assert len(router.calls) == 1
    assert manifest["timeline"][0]["props"]["src"] == src
    names = [item["props"]["src"] for item in staged["timeline"]]
    assert names[0] == names[1]
    assert all(Path(name).name == name and name.endswith(".png") for name in names)
    assert [(tmp_path / name).read_bytes() for name in names] == [b"remote", b"remote", b"local", b"image"]


@pytest.mark.asyncio
async def test_lottie_rejects_secondary_links(tmp_path, monkeypatch):
    monkeypatch.setattr(output, "OUTPUT_ROOT", tmp_path)
    (tmp_path / "layer.json").write_text(json.dumps({
        "layers": [], "assets": [{"u": "https://example.test/", "p": "layer.png"}],
    }))
    with pytest.raises(ValueError, match="embedded"):
        await remotion_media.stage_render_media(_manifest("/api/outputs/layer.json", "LottieNode"), tmp_path)


@pytest.mark.asyncio
async def test_source_budget_applies_to_whole_export(tmp_path, monkeypatch):
    monkeypatch.setattr(remotion_media, "MAX_MEDIA_BYTES", 5)
    manifest = _manifest("data:image/png,one")
    manifest["timeline"].extend(_manifest("data:image/png,two")["timeline"])
    with pytest.raises(ValueError, match="export limit"):
        await remotion_media.stage_render_media(manifest, tmp_path)


@pytest.fixture
def worker(tmp_path, monkeypatch):
    if not shutil.which("node"):
        pytest.skip("Node.js is required for the Remotion worker")
    script = tmp_path / "worker.mjs"
    script.write_text("""
import { readFileSync, writeFileSync } from 'node:fs';
const [request, output] = process.argv.slice(2);
const {mediaDir, manifest} = JSON.parse(readFileSync(request, 'utf8'));
writeFileSync(output, 'partial');
if (manifest.mode === 'stall') process.on('SIGTERM', () => {});
console.log(JSON.stringify({type: 'progress', value: 0.5}));
if (manifest.mode === 'stall') {
  setInterval(() => {}, 1000);
} else if (manifest.mode === 'oversize' || manifest.mode === 'long') {
  const error = '試'.repeat(manifest.mode === 'oversize' ? 100000 : 3000) + ' at end';
  console.log(JSON.stringify({type: 'error', error}));
  process.exitCode = 1;
} else if (manifest.mode === 'fail') {
  process.stderr.write('z'.repeat(200000) + 'end of error');
  process.exitCode = 1;
} else {
  const name = manifest.timeline[0].props.src;
  writeFileSync(output, readFileSync(mediaDir + '/' + name));
}
""")
    monkeypatch.setattr(remotion_render, "_RENDER_SCRIPT", script)
    monkeypatch.setattr(remotion_render, "TERMINATION_GRACE_SECONDS", 0.1)
    calls = []
    spawn = remotion_render._spawn_subprocess

    async def track(*args, **kwargs):
        child = await spawn(*args, **kwargs)
        calls.append((child, Path(args[2]).parent))
        return child

    monkeypatch.setattr(remotion_render, "_spawn_subprocess", track)
    return calls


@pytest.mark.asyncio
async def test_worker_gets_staged_input_and_cleans_scratch(worker, tmp_path):
    progress = []
    result = await remotion_render.render_remotion_manifest(
        _manifest("data:image/png,test"), output_dir=tmp_path / "out", on_progress=progress.append)
    assert result.read_bytes() == b"test"
    assert progress == [0.5, 1.0]
    assert not worker[0][1].exists()


@pytest.mark.asyncio
@pytest.mark.parametrize("reason", ["cancel", "callback", "timeout", "stderr"])
async def test_failure_stops_worker_and_removes_output(worker, tmp_path, monkeypatch, reason):
    if reason == "timeout":
        monkeypatch.setattr(remotion_render, "RENDER_TIMEOUT_SECONDS", 1.5)
    ready = asyncio.Event()

    def progress(value):
        ready.set()
        if reason == "callback":
            raise ValueError("failed callback")

    folder = tmp_path / "out"
    task = asyncio.create_task(remotion_render.render_remotion_manifest(
        {"mode": "fail" if reason == "stderr" else "stall"}, output_dir=folder, on_progress=progress))
    await asyncio.wait_for(ready.wait(), 5)
    if reason == "cancel":
        task.cancel()
    error = {"cancel": asyncio.CancelledError, "callback": ValueError}.get(reason, RuntimeError)
    with pytest.raises(error) as exc:
        await asyncio.wait_for(task, 5)
    if reason == "stderr":
        assert "end of error" in str(exc.value)
        assert len(str(exc.value)) < remotion_render.ERROR_BYTES + 100
    if reason == "timeout":
        assert "30 minutes" in str(exc.value)
    proc, scratch = worker[0]
    assert proc.returncode is not None
    assert not scratch.exists()
    assert not list(folder.iterdir())


@pytest.mark.asyncio
async def test_inline_svg_takes_priority_and_is_staged_once_by_utf8_bytes(tmp_path, monkeypatch):
    markup = "<svg>測試</svg>"
    size = len(markup.encode())
    monkeypatch.setattr(remotion_media, "MAX_INLINE_BYTES", size)
    monkeypatch.setattr(remotion_media, "MAX_MEDIA_BYTES", size)
    manifest = _manifest("http://unused.example.test/image", "SVGInput")
    layer = manifest["timeline"][0]
    layer["props"]["svg"] = markup
    manifest["timeline"].append({"componentType": "SVGInput", "props": {"svg": markup}})
    manifest["timeline"].extend(_manifest("http://unused.example.test/other", "TextNode")["timeline"])
    with respx.mock as router:
        await remotion_media.validate_render_sources(manifest)
        staged = await remotion_media.stage_render_media(manifest, tmp_path)
        assert not router.calls
    first, second, text = staged["timeline"]
    assert first["props"] == second["props"] == {"src": "media-0.svg"}
    assert text["props"] == {}
    assert (tmp_path / "media-0.svg").read_bytes() == markup.encode()
    assert layer["props"]["svg"] == markup
    monkeypatch.setattr(remotion_media, "MAX_MEDIA_BYTES", size - 1)
    with pytest.raises(ValueError, match="export limit"):
        await remotion_media.validate_render_sources(manifest)
    monkeypatch.setattr(remotion_media, "MAX_INLINE_BYTES", size - 1)
    with pytest.raises(ValueError, match="SVG on layer 1"):
        await remotion_media.validate_render_sources(manifest)


@pytest.mark.asyncio
async def test_inline_svg_counts_toward_the_distinct_source_limit(monkeypatch):
    monkeypatch.setattr(remotion_media, "MAX_SOURCES", 1)
    manifest = _manifest("data:image/png,one")
    manifest["timeline"].append({"componentType": "SVGInput", "props": {"svg": "<svg/>"}})
    with pytest.raises(ValueError, match="64 different"):
        await remotion_media.validate_render_sources(manifest)


@pytest.mark.parametrize("component", ["SVGInput", "LottieNode", "ImageAssetNode", "VideoAssetNode"])
def test_empty_media_layer_identified_before_queueing(component, monkeypatch):
    app = FastAPI()
    app.include_router(render_exports.router)
    start = Mock()
    monkeypatch.setattr(render_exports.render_job_manager, "start", start)
    manifest = _manifest("data:image/png,test")
    manifest["timeline"].extend(_manifest("", component)["timeline"])
    with TestClient(app) as client:
        response = client.post("/api/remotion-render", json={"manifest": manifest})
    assert response.status_code == 400 and "layer 2" in response.json()["detail"]
    start.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize("reason", ["missing", "oversize", "long"])
async def test_worker_failures_have_bounded_diagnostics_and_recovery_copy(worker, tmp_path, monkeypatch, reason):
    from services import render_jobs

    if reason == "missing":
        async def unavailable(*args, **kwargs):
            raise FileNotFoundError("machine-specific details")
        monkeypatch.setattr(remotion_render, "_spawn_subprocess", unavailable)
    errors = []
    folder = tmp_path / "finished"

    async def run(progress):
        try:
            return await remotion_render.render_remotion_manifest(
                {"mode": reason}, output_dir=folder, on_progress=progress)
        except RuntimeError as exc:
            errors.append(str(exc))
            raise

    job = render_jobs.RenderJobManager().start("remotion", run)
    await asyncio.wait_for(job.task, 8)
    assert job.status == "failed" and job.output_url is None
    assert len(errors) == 1 and len(errors[0].encode()) < remotion_render.ERROR_BYTES + 100
    if reason == "missing":
        assert "Install Node.js" in job.error and "machine-specific" not in job.error
    else:
        assert "Check each layer" in job.error and "試" not in job.error
        assert worker[0][0].returncode is not None and not worker[0][1].exists()
        assert ("size limit" if reason == "oversize" else "at end") in errors[0]
    assert not list(folder.iterdir())

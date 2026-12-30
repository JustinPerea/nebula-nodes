"""Exercise the export boundary with mocked media and a disposable Node worker."""
import asyncio
import json
import shutil
from pathlib import Path
from unittest.mock import Mock

import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from routes import render_exports
from services import output, remotion_media, remotion_render


def _manifest(src, component="ImageNode"):
    return {"graph": {"nodes": [], "edges": []}, "timeline": [
        {"componentType": component, "props": {"src": src}},
    ]}


@pytest.mark.parametrize("src", ["http://example.test/i", "https://127.0.0.1/i", "file:///tmp/image.png",
                                  "https://[::1]/i", "data:text/html,hello", "relative.png", 7])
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

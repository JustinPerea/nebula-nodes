import base64
from pathlib import Path

import pytest

from models.graph import GraphNode
from services import output
from services.output import output_node_stem, save_base64_image_named


def test_save_base64_image_named_writes_to_exact_filename(tmp_path: Path) -> None:
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16  # minimal-ish
    b64 = base64.b64encode(png_bytes).decode()
    out = save_base64_image_named(b64, tmp_path, name="node123_partial_0")
    assert out == tmp_path / "node123_partial_0.png"
    assert out.read_bytes() == png_bytes


def test_save_base64_image_named_accepts_extension(tmp_path: Path) -> None:
    b64 = base64.b64encode(b"x").decode()
    out = save_base64_image_named(b64, tmp_path, name="n", extension="jpg")
    assert out == tmp_path / "n.jpg"


def test_save_base64_image_named_rejects_encoded_oversize_before_decode(
    tmp_path: Path, monkeypatch,
) -> None:
    monkeypatch.setitem(output.MAX_DOWNLOAD_BYTES, "Image", 3)

    def decode(*_args, **_kwargs):
        raise AssertionError("oversized base64 must not be decoded")

    monkeypatch.setattr(output.base64, "b64decode", decode)
    with pytest.raises(ValueError, match="3-byte limit"):
        save_base64_image_named("AAAAA", tmp_path, name="oversize")
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("name", ["a/b", r"a\b", "n..2", ".", "/absolute"])
def test_graph_rejects_path_components_and_output_stems_are_local(name):
    with pytest.raises(ValueError, match="node ID"):
        GraphNode(id=name, definitionId="text-input")
    stem = output_node_stem(name)
    assert "/" not in stem and "\\" not in stem and ".." not in stem
    assert stem == output_node_stem(name)
    assert stem != output_node_stem(name + "!")


def test_named_output_requires_a_single_regular_filename(tmp_path):
    other = tmp_path / "existing.png"
    other.write_bytes(b"safe")
    (tmp_path / "n_final.png").symlink_to(other)
    for name, ext in [("n_final", "png"), ("nested/name", "png"), ("n", "bad/extension")]:
        with pytest.raises(ValueError):
            save_base64_image_named("eA==", tmp_path, name, ext)
    assert other.read_bytes() == b"safe"


@pytest.mark.asyncio
async def test_stream_persists_with_safe_filename_and_rejects_alias(tmp_path):
    from execution.stream_runner import _persist_final_image

    name = "Test name"
    value = "data:image/png;base64,eA=="
    path = Path(await _persist_final_image(value, tmp_path, name))
    assert path.name == output_node_stem(name) + "_final.png"
    assert path.parent == tmp_path.resolve()
    assert path.read_bytes() == b"x"
    (tmp_path / "n_final.png").symlink_to(path)
    with pytest.raises(ValueError):
        await _persist_final_image(value, tmp_path, "n")

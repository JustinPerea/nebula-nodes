"""Pins provider contracts that must survive future public-catalog refreshes."""
from __future__ import annotations

import importlib.util
import json
import re
from pathlib import Path
import sys

from jsonschema import Draft202012Validator
import pytest

ROOT = Path(__file__).resolve().parents[2]
CATALOG = json.loads((ROOT / "backend/data/krea_gateway_models.json").read_text())
REGISTRY = json.loads((ROOT / "backend/data/node_definitions.json").read_text())
SPEC = importlib.util.spec_from_file_location("sync_krea_catalog", ROOT / "scripts/sync-krea-catalog.py")
SYNC = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SYNC)


def test_public_catalog_and_offline_sync_are_pinned(monkeypatch):
    assert CATALOG["sourceUrl"] == "https://api.krea.ai/openapi.json"
    assert len(CATALOG["openapiSha256"]) == 64

    def network_forbidden(*_args, **_kwargs):
        raise AssertionError("Catalog checks must not contact the provider")

    monkeypatch.setattr(SYNC.urllib.request, "urlopen", network_forbidden)
    monkeypatch.setattr(sys, "argv", ["sync-krea-catalog.py", "--check"])
    SYNC.main()


@pytest.mark.parametrize("node_id,model", CATALOG["models"].items())
def test_each_model_has_a_valid_request_contract_and_valid_control_defaults(node_id, model):
    schema = model["requestSchema"]
    Draft202012Validator.check_schema(schema)
    if model.get("foldedInto"):
        # A route of a hand-built route-table node (FOLDED): no node of its own.
        assert node_id not in REGISTRY and model["foldedInto"] in REGISTRY
        return
    definition = REGISTRY[node_id]
    assert definition["apiProvider"] == "krea"
    direct = SYNC.DIRECT_ROUTES.get(model["endpoint"])
    if direct is None:
        assert definition["envKeyName"] == "KREA_API_TOKEN"
        assert "directKeyName" not in definition and "sharedParams" not in definition
    else:
        # A model its maker also sells: the maker key wins, Krea is the fallback.
        assert definition["envKeyName"] == [direct["directKeyName"], "KREA_API_TOKEN"]
        assert definition["directKeyName"] == direct["directKeyName"]
        shared = {param["key"] for param in definition["sharedParams"]}
        krea_only = {param["key"] for param in definition["falParams"]}
        assert shared | krea_only == {param["key"] for param in definition["params"]}
        assert not shared & krea_only and "_kreaAuth" in shared
        # Krea-only fields that keep a run on Krea when set: never defaulted,
        # or every new node would skip the maker route.
        blocked = definition["directRoute"].get("blockedBy", [])
        assert blocked == direct.get("directBlockedBy", []) and set(blocked) <= krea_only
        assert not [p for p in definition["falParams"] if p["key"] in blocked and p.get("default") is not None]
    assert definition["apiEndpoint"] == model["endpoint"]
    assert model["endpoint"].startswith(tuple(SYNC.MEDIA_ROUTES))
    assert definition["category"] == SYNC.category_for(model["endpoint"], model["mediaType"])
    assert {param["key"] for param in definition["params"]} == set(schema["properties"]) | {"_kreaAuth"}
    for param in definition["params"]:
        if param["key"] == "_kreaAuth":
            assert param["default"] == "api-token"
            assert {option["value"] for option in param["options"]} == {"api-token", "mcp"}
            continue
        assert param["required"] == (param["key"] in schema.get("required", []))
        if "default" in param:
            default = param["default"]
            if param["key"] in model["jsonParams"]:
                default = json.loads(default)
            Draft202012Validator(schema["properties"][param["key"]]).validate(default)


def test_google_and_openai_reference_ports_keep_provider_limits():
    for node_id in ("krea-image-openai-gpt-image-2", "krea-image-google-nano-banana-2"):
        model = CATALOG["models"][node_id]
        port = next(port for port in model["inputPorts"] if port["id"] == "image_urls")
        assert port["dataType"] == "Image" and port["multiple"]
        assert port.get("maxConnections") == model["requestSchema"]["properties"]["image_urls"].get("maxItems")
    video = REGISTRY["krea-video-kling-kling-3-0"]
    inputs = {port["id"]: port["dataType"] for port in video["inputPorts"]}
    assert inputs["start_image"] == inputs["end_image"] == "Image"
    assert video["outputPorts"][0]["dataType"] == "Video"


def test_nullable_scalar_controls_are_numeric_and_preserve_bounds():
    schema = {"properties": {"seed": {"type": ["number", "null"], "minimum": 0, "maximum": 10}}}
    params, _, json_params = SYNC.fields_for(schema)
    assert params == [{"key": "seed", "label": "Seed", "required": False,
                       "type": "float", "min": 0, "max": 10, "step": 0.01}]
    assert not json_params


def test_nested_duration_choices_become_real_numeric_enums():
    schema = {"properties": {"duration": {"anyOf": [
        {"anyOf": [{"type": "number", "const": 5}, {"type": "number", "const": 10}]},
        {"type": "number", "const": 15}], "default": 5}}}
    params, _, json_params = SYNC.fields_for(schema)
    assert params[0]["type"] == "enum"
    assert [option["value"] for option in params[0]["options"]] == [5, 10, 15]
    assert params[0]["default"] == 5
    assert not json_params


def test_gateway_additions_preserve_original_provider_choices():
    assert REGISTRY["gpt-image-2-generate"]["apiProvider"] == "openai"
    assert REGISTRY["nano-banana"]["apiProvider"] == "google"
    assert REGISTRY["krea-2-generate"]["apiEndpoint"] == "/generate/image/krea/krea-2/{variant}"
    assert {"krea-style-train", "krea-style-search", "krea-image-style-reference",
            "krea-style", "krea-moodboard"}.issubset(REGISTRY)


def test_regeneration_preserves_unrelated_inline_registry_formatting():
    source = '{\n  "existing": { "params": [{ "value": 1 }], "id": "existing" }\n}\n'
    updated = SYNC.registry_source(source, {"new": {"docUrl": SYNC.DOC_URL}})
    assert source[:-3] in updated
    assert SYNC.registry_source(updated, {"new": {"docUrl": SYNC.DOC_URL}}) == updated


def test_audio_routes_are_first_class_audio_nodes():
    music = REGISTRY["krea-audio-elevenlabs-music-v2-5"]
    assert music["category"] == "audio-gen"
    assert [port["id"] for port in music["inputPorts"]] == ["prompt", "composition_plan"]
    assert music["outputPorts"][0] == {"id": "audio", "label": "Audio", "dataType": "Audio", "required": True}
    assert {param["key"] for param in music["params"]} >= {"music_length_ms", "force_instrumental"}
    audio = {node_id for node_id, model in CATALOG["models"].items() if model["mediaType"] == "Audio"}
    assert all(CATALOG["models"][node_id]["endpoint"].startswith("/generate/audio/") for node_id in audio)



def test_enhance_routes_output_the_media_they_upscale_and_3d_routes_output_meshes():
    image = REGISTRY["krea-enhance-magnific-creative-enhance"]
    video = REGISTRY["krea-enhance-topaz-video-upscale"]
    mesh = REGISTRY["krea-3d-microsoft-trellis-2"]
    assert image["category"] == video["category"] == "transform"
    assert image["outputPorts"][0]["dataType"] == "Image"
    assert video["outputPorts"][0]["dataType"] == "Video"
    assert {port["id"]: port["dataType"] for port in video["inputPorts"]}["video_url"] == "Video"
    assert mesh["category"] == "3d-gen"
    assert [port["id"] for port in mesh["outputPorts"]] == ["mesh", "meshes", "artifacts", "job"]
    families = {SYNC.route_family(model["endpoint"]) for model in CATALOG["models"].values()}
    assert families == {"image", "video", "audio", "enhance", "3d"}


def test_generated_prices_keep_the_kling_multi_shot_guard_and_the_audio_note():
    """The guard lives in the generator, so a catalog refresh can't drop it."""
    entries, _ = SYNC.pricing_entries(CATALOG)
    kling = entries["krea-video-kling-kling-3-0"]
    assert kling["rows"] and all(row["match"]["multi_prompt"] == "" for row in kling["rows"])
    assert "multi_prompt" in kling["priceParams"] and "Multi-prompt runs are unpriced" in kling["notes"]
    assert any(source["url"].startswith("https://kling.ai/") for source in kling["sources"])
    krea_prices = {node_id: entry["routes"].get("krea") if "routes" in entry else entry
                   for node_id, entry in entries.items()}
    krea_prices = {node_id: entry for node_id, entry in krea_prices.items() if entry}
    audio_free = {node_id for node_id, entry in krea_prices.items()
                  if "doesn't vary with generate_audio" in entry["notes"]}
    assert audio_free == {
        "krea-video-alibaba-happywan", "krea-video-alibaba-happywan-prime",
        "krea-video-alibaba-wan-2-5", "krea-video-black-forest-labs-flux-3-max",
        "krea-video-lightricks-ltx-video-2-19b", "krea-video-lightricks-ltx-video-2-5-fast",
        "krea-video-lightricks-ltx-video-2-5-pro", "krea-video-pixverse-pixverse-v7",
        "krea-video-sand-ai-magi-2", "krea-video-vidu-q3",
    }
    # Where Krea does charge for audio, the price keys on it and there is no such note.
    assert "generate_audio" in kling["priceParams"]


def test_direct_route_models_price_both_routes():
    """A Krea node its maker also sells carries Krea's price and the maker's,
    so the estimate follows the route the run takes (maker key wins, the Krea
    plan wins over both)."""
    entries, _ = SYNC.pricing_entries(CATALOG)
    for node_id, model in CATALOG["models"].items():
        direct = SYNC.DIRECT_ROUTES.get(model["endpoint"])
        entry = entries.get(node_id)
        if direct is None:
            assert entry is None or "routes" not in entry
            continue
        if not direct.get("pricing"):
            # Unpriced on the maker (OpenAI GPT Image 2 / 2.5, Runway Ruby):
            # the entry holds only Krea's own price, if Krea publishes one.
            assert entry is None or set(entry["routes"]) == {"krea"}, node_id
            continue
        provider = direct["pricing"]["provider"]
        # Krea's own route is priced when Krea's price maps onto the request
        # (Gemini Omni Flash 1.1 has no x-krea-pricing block; Grok Imagine
        # 2.0's depends on a count the request doesn't set).
        krea_alone: dict = {}
        SYNC.krea_entry(node_id, model, CATALOG, krea_alone, {})
        krea = {"krea"} if node_id in krea_alone else set()
        assert set(entry["routes"]) == krea | {provider}, node_id
        if krea:
            assert entry["routes"]["krea"].get("provider", "krea") == "krea"
        if provider != "google":
            maker = entry["routes"][provider]
            assert maker.get("provider", provider) == provider, node_id
            assert maker["rows"] and maker["notes"] and maker["sources"], node_id
            assert all(source["url"].startswith("https://") and source["quote"] for source in maker["sources"]), node_id
            if provider in ("ideogram", "runway"):
                assert maker["checked"] == SYNC.MAKER_CHECKED
                assert all(source["url"] in (SYNC.IDEOGRAM_PRICING_URL, SYNC.RUNWAY_PRICING_URL)
                           for source in maker["sources"])
            if provider == "elevenlabs":
                assert maker["checked"] == SYNC.ELEVENLABS_CHECKED
                assert any(source["url"] == SYNC.ELEVENLABS_PRICING_URL for source in maker["sources"])
                assert maker["multiplyBy"] == ["music_length_ms"]
            if provider == "bytedance":
                assert maker["sources"] == direct["pricing"]["sources"]
            continue
        google = entry["routes"]["google"]
        assert google.get("provider", "google") == "google"
        assert google["rows"] and google["checked"] == direct["pricing"].get("checked", SYNC.GOOGLE_CHECKED)
        maker_pages = ("https://ai.google.dev/gemini-api/docs/", "https://cloud.google.com/gemini-enterprise-agent-platform/",
                       "https://docs.cloud.google.com/gemini-enterprise-agent-platform/")
        assert all(source["url"].startswith(maker_pages) for source in google["sources"])
        assert any(source["url"] in (SYNC.GOOGLE_PRICING_URL, SYNC.VERTEX_PRICING_URL) for source in google["sources"])
        if direct["model"] not in SYNC.REFERENCE_IMAGE_COST:
            # Video routes: one price per second of the node's duration.
            assert google["per"] == "second" and google["multiplyBy"] == ["duration"]
            continue
        # Every image row is a range: the output image, up to it plus 14
        # reference images at the model's input rate (billed per call).
        per_image = SYNC.REFERENCE_IMAGE_COST[direct["model"]][0]
        for row, source_row in zip(google["rows"], direct["pricing"]["rows"]):
            low, high = row["price"]
            assert low == source_row["price"]
            assert high >= low + SYNC.MAX_REFERENCE_IMAGES * per_image > low


# -- models folded into route-table nodes ----------------------------------------

def test_folded_models_are_routes_of_their_nodes_not_nodes():
    folded = {key: model for key, model in CATALOG["models"].items() if model.get("foldedInto")}
    assert {model["endpoint"] for model in folded.values()} == set(SYNC.FOLDED)
    generated = SYNC.definitions(CATALOG)
    entries, _ = SYNC.pricing_entries(CATALOG)
    node_route = SYNC._node_route()
    for key, model in folded.items():
        node_id, route_id, port_fields = SYNC.FOLDED[model["endpoint"]]
        assert model["foldedInto"] == node_id and model.get("portFields", {}) == port_fields
        assert key not in generated and key not in entries
        route = next(route for route in REGISTRY[node_id]["routes"] if route["id"] == route_id)
        endpoint = node_route.route_endpoint(REGISTRY[node_id], route, model.get("endpointParams"))
        assert route["provider"] == "krea" and endpoint == model["endpoint"]
    # A full refresh stamps all routes together. --only can override the stamp.
    krea_3 = CATALOG["models"]["krea-image-krea-krea-3"]
    assert krea_3.get("fetchedAt", CATALOG["fetchedAt"]) == "2026-12-31"
    assert len(krea_3.get("openapiSha256", CATALOG["openapiSha256"])) == 64
    assert krea_3["displayName"] == "Krea 3" and "pricing" not in krea_3


def _broken(node_id, change):
    registry = json.loads(json.dumps(REGISTRY))
    route = next(route for route in registry[node_id]["routes"] if route["provider"] == "krea")
    change(registry[node_id], route)
    return SYNC.folded_problems(CATALOG, registry)


def test_folded_check_ties_each_krea_route_to_its_request_schema():
    assert SYNC.folded_problems(CATALOG, REGISTRY) == []
    # A param the schema lacks, a value outside its enum, a range past its
    # bounds, a port it can't take, a wrong endpoint, a missing route.
    assert any("sends 'draft'" in p for p in _broken(
        "flux-3-video", lambda d, r: r.setdefault("params", []).append(
            {"key": "draft", "label": "Draft", "type": "boolean", "required": False})))
    assert any("'uhd'" in p or "uhd" in p for p in _broken(
        "flux-3-video", lambda d, r: r["valueMap"]["resolution"].update({"uhd": "4320p"})))
    assert any("max 25" in p for p in _broken(
        "flux-3-video", lambda d, r: next(p for p in d["sharedParams"] if p["key"] == "duration").update(max=25)))
    assert any("port keyframes" in p for p in _broken(
        "flux-3-video", lambda d, r: r["rules"]["ports"].pop("keyframes")))
    assert any("port images goes as 'images'" in p for p in _broken(
        "flux-3-video", lambda d, r: d["inputPorts"].append(
            {"id": "images", "label": "Images", "dataType": "Image", "required": False})))
    assert any("doesn't name" in p for p in _broken(
        "flux-video-edit", lambda d, r: r.update(endpoint="/generate/video/black-forest-labs/flux-3-video")))
    assert any("has no Krea route" in p for p in _broken(
        "krea-3", lambda d, r: r.update(provider="fal")))
    assert any("creativity=1 sends 1" in p for p in _broken(
        "flux-video-upscale", lambda d, r: r.pop("valueMap")))


def test_krea_2_billing_tiers_are_priced_from_the_catalog():
    """k2BillingTier isn't a request field; the generator maps it onto the
    reference inputs (K2_TIER) for the catalog nodes and krea-2-generate."""
    entries, skipped = SYNC.pricing_entries(CATALOG, REGISTRY)
    for node_id in ("krea-image-krea-krea-2-medium", "krea-image-krea-krea-2-large",
                    "krea-image-krea-krea-2-medium-turbo", "krea-2-generate"):
        assert node_id in entries and node_id not in skipped
        assert entries[node_id]["generatedBy"] == SYNC.PRICING_GENERATOR
    # The pinned Krea 2 guide states Medium and Large; a drift from the OpenAPI stops the script.
    model = dict(CATALOG["models"]["krea-image-krea-krea-2-medium"])
    points = [{**point, "amount": point["amount"] + 0.01} for point in model["pricing"]["price_points"]]
    model["pricing"] = {**model["pricing"], "price_points": points}
    with pytest.raises(ValueError, match="differ from the guide"):
        SYNC.k2_catalog_entry("krea-image-krea-krea-2-medium", model, CATALOG, {}, {})
    # So does a change to the guide alone (pinned by --refresh-guide / --refresh).
    moved = {**CATALOG, SYNC.K2_GUIDE_KEY: {**CATALOG[SYNC.K2_GUIDE_KEY],
                                            "prices": {"medium": [0.03, 0.035, 0.05]}}}
    with pytest.raises(ValueError, match="differ from the guide"):
        SYNC.k2_catalog_entry("krea-image-krea-krea-2-medium", CATALOG["models"]["krea-image-krea-krea-2-medium"],
                              moved, {}, {})
    turbo = {**CATALOG, SYNC.K2_GUIDE_KEY: {**CATALOG[SYNC.K2_GUIDE_KEY],
                                            "prices": {**CATALOG[SYNC.K2_GUIDE_KEY]["prices"], "turbo": [1, 2, 3]}}}
    with pytest.raises(ValueError, match="turbo: OpenAPI prices .* differ from the guide"):
        SYNC.pricing_entries(turbo, REGISTRY)


K2_GUIDE_PRICING = """# Krea 2 API overview

## Pricing

| Variant | Text-to-image | With style references | With moodboards |
| - | - | - | - |
| **Medium** | \\$0.030 | \\$0.035 | \\$0.040 |
| **Large** | \\$0.060 | \\$0.065 | \\$0.070 |

<Note>
  Combining moodboards **with** style references does not increase the price per generation — you pay the moodboard rate (\\$0.040 Medium / \\$0.070 Large).
</Note>

## Endpoints
"""


def test_the_krea_2_guide_pricing_is_parsed_and_pinned():
    guide = SYNC.parse_k2_guide(K2_GUIDE_PRICING, "2026-10-19")
    assert guide["prices"] == {"medium": [0.03, 0.035, 0.04], "large": [0.06, 0.065, 0.07]}
    # The new guide adds Turbo but preserves both original rows.
    assert guide["prices"].items() <= CATALOG[SYNC.K2_GUIDE_KEY]["prices"].items()
    assert guide["quote"].startswith("| **Medium** | $0.030 | $0.035 | $0.040 | ... | **Large** |")


K2_GUIDE_ADMONITION = K2_GUIDE_PRICING.replace(
    "<Note>\n  Combining", "> [!NOTE]\n>\n> Combining").replace("\n</Note>", "")


def test_the_krea_2_guide_note_reads_as_a_markdown_admonition_too():
    # Krea's guide moved the note from a <Note> block to "> [!NOTE]" lines.
    assert "> [!NOTE]" in K2_GUIDE_ADMONITION and "<Note>" not in K2_GUIDE_ADMONITION
    guide = SYNC.parse_k2_guide(K2_GUIDE_ADMONITION, "2026-11-22")
    pinned = SYNC.parse_k2_guide(K2_GUIDE_PRICING, "2026-10-19")
    assert {key: guide[key] for key in ("prices", "quote")} == {key: pinned[key] for key in ("prices", "quote")}


@pytest.mark.parametrize("text", [
    K2_GUIDE_ADMONITION.replace("> [!NOTE]", "> [!WARNING]"),
    K2_GUIDE_ADMONITION.replace("Large).", "Large).\n> LoRA styles bill the style reference rate."),
    # Only the note may be quoted: a quoted price row or separator, a second
    # note, or a bare ">" outside the note is a change to re-read.
    K2_GUIDE_ADMONITION.replace("| **Large** |", "> | **Large** |"),
    K2_GUIDE_ADMONITION.replace("| - | - | - | - |", "> | - | - | - | - |"),
    K2_GUIDE_ADMONITION.replace("## Endpoints", "> [!NOTE]\n> Combining moodboards **with** style references does "
                                "not increase the price per generation — you pay the moodboard rate (\\$0.040 "
                                "Medium / \\$0.070 Large).\n\n## Endpoints"),
    K2_GUIDE_ADMONITION.replace("| - | - | - | - |", "| - | - | - | - |\n>"),
])
def test_an_unknown_admonition_line_still_stops_the_refresh(text):
    with pytest.raises(ValueError, match="doesn't read"):
        SYNC.parse_k2_guide(text, "2026-11-22")


@pytest.mark.parametrize("change, message", [
    # A new note in the section (say, which tier a LoRA bills) needs a human re-read.
    (lambda text: text.replace("</Note>", "</Note>\n\nLoRA styles bill the style reference rate."), "doesn't read"),
    (lambda text: text.replace("With moodboards |", "With moodboards | With LoRAs |"), "doesn't read"),
    (lambda text: text.replace("you pay the moodboard rate", "you pay both rates"), "doesn't read"),
    (lambda text: text.replace("0.070 Large)", "0.075 Large)"), "don't match"),
    (lambda text: text.replace("## Pricing", "## Prices"), "no '## Pricing'"),
])
def test_a_krea_2_guide_change_stops_the_refresh(change, message):
    with pytest.raises(ValueError, match=message):
        SYNC.parse_k2_guide(change(K2_GUIDE_PRICING), "2026-10-19")


def test_a_raw_value_or_field_name_is_shown_as_words_with_initialisms_in_capitals():
    shown = {value: SYNC.option_label(value) for value in
             ("glb", "png", "3d_renders", "automatic", "xhigh", "hdr", "dolly_in", "landscape_16_9", "1080p", "2K")}
    assert shown == {"glb": "GLB", "png": "PNG", "3d_renders": "3D renders", "automatic": "Automatic",
                     "xhigh": "Extra high", "hdr": "HDR", "dolly_in": "Dolly in", "landscape_16_9": "Landscape 16:9",
                     "1080p": "1080p", "2K": "2K"}
    assert SYNC.label("hdr") == "HDR" and SYNC.label("image_urls") == "Image URLs"


def test_a_version_number_is_not_read_as_a_ratio_and_two_options_never_read_the_same():
    assert SYNC.option_label("landscape_16_9") == "Landscape 16:9"
    assert SYNC.option_label("flux_1_1_pro") == "Flux 1 1 pro"
    assert [option["label"] for option in SYNC.option_list("mode", ["std", "pro"])] == ["Standard", "Pro"]
    with pytest.raises(SystemExit, match="two options read the same"):
        SYNC.option_list("mode", ["std", "standard"])


def test_no_generated_krea_option_label_is_a_raw_lower_case_value():
    raw = []
    for node_id, node in REGISTRY.items():
        if not node_id.startswith("krea-"):
            continue
        for param in node.get("params") or []:
            for option in param.get("options") or []:
                label = option.get("label")
                if isinstance(label, str) and label == option.get("value") and re.fullmatch(r"[a-z][a-z0-9_]*", label):
                    raw.append((node_id, param["key"], label))
    assert raw == []

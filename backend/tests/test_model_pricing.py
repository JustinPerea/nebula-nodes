"""The curated price table: its shape, its provenance, and the estimate."""
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from main import app  # noqa: E402
from services import model_pricing  # noqa: E402
from services.node_registry import NodeRegistry  # noqa: E402

CASES = json.loads((Path(__file__).parent / "fixtures" / "pricing_cases.json").read_text())


@pytest.mark.parametrize("case", CASES["cases"], ids=[c["name"] for c in CASES["cases"]])
def test_estimate_matches_shared_cases(case):
    entry = CASES["pricing"]["nodes"].get(case["nodeId"])
    definition = CASES["definitions"].get(case["nodeId"], {})
    result = model_pricing.estimate_node(entry, definition, case["params"], case.get("routeProvider"),
                                         case.get("wired", []), case.get("size"))
    expected = case["expected"]
    if expected is None:
        assert result is None
    else:
        assert result["currency"] == expected["currency"]
        assert result["low"] == pytest.approx(expected["low"])
        assert result["high"] == pytest.approx(expected["high"])
        assert result.get("plus") == expected.get("plus")


def test_fixture_table_is_valid():
    assert model_pricing.validate_pricing(CASES["pricing"], CASES["definitions"]) == []


def test_shipped_table_is_valid_against_the_registry():
    pricing = model_pricing.load_pricing()
    assert model_pricing.validate_pricing(pricing, NodeRegistry().get_all()) == []


def test_validation_catches_unsourced_and_unknown_entries():
    definitions = CASES["definitions"]
    bad = {
        "nodes": {
            "img": {"currency": "usd", "per": "image", "rows": [{"match": {"quality": "ultra"}, "price": -1}],
                    "sources": [{"url": "http://example.com", "quote": ""}], "checked": "10/10/2026"},
            "ghost": {"currency": "usd", "per": "image", "rows": [], "sources": [], "checked": "2026-10-10"},
            "cu": {"currency": "krea_cu", "per": "image", "rows": [{"match": {}, "price": 1}],
                   "sources": [{"url": "https://example.com", "quote": "x"}], "checked": "2026-10-10"},
        }
    }
    problems = "\n".join(model_pricing.validate_pricing(bad, definitions))
    for expected in ("checked must be an ISO date", "https url", "quoted price line",
                     "price must be", "quality='ultra' is not an option", "ghost: no such node",
                     "krea_cu is not described"):
        assert expected in problems


def test_pricing_route_serves_the_table():
    response = TestClient(app).get("/api/pricing")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"currencies", "nodes"}


def test_route_provider_prefers_the_direct_key_then_falls_back():
    veo = NodeRegistry().get_all()["veo-3"]
    assert model_pricing.route_provider(veo, {"GOOGLE_API_KEY": "set", "FAL_KEY": "set"}) == "google"
    assert model_pricing.route_provider(veo, {"FAL_KEY": "set"}) == "fal"
    assert model_pricing.route_provider(veo, {}) == veo["apiProvider"]
    # Vertex is a direct route too and bills Google's listed amounts.
    assert model_pricing.route_provider(veo, {"GOOGLE_VERTEX_CREDENTIALS": "{}", "FAL_KEY": "set"}) == "google"


def test_real_table_prices_veo_by_model_and_resolution():
    veo = NodeRegistry().get_all()["veo-3"]
    entry = model_pricing.load_pricing()["nodes"]["veo-3"]
    default = model_pricing.estimate_node(entry, veo, {}, "google")
    assert default == {"currency": "usd", "low": 3.2, "high": 3.2}, "8 s at 720p on Veo 3.1"
    fast_4k = model_pricing.estimate_node(
        entry, veo, {"model": "veo-3.1-fast-generate-001", "resolution": "4k", "duration": "4"}, "google",
    )
    assert fast_4k["low"] == pytest.approx(1.2)
    on_fal = model_pricing.estimate_node(entry, veo, {}, "fal")
    assert on_fal == {"currency": "usd", "low": 3.2, "high": 3.2}, "fal lists Veo 3.1 with sound at $0.40 a second"


def test_real_table_prices_jev_at_its_context_ceiling():
    """Jev bills input tokens only, so one request costs at most its context
    limit: 64k tokens ($0.0027) by default, 262k ($0.011) with Long context.
    The spend gate budgets the high end, so agent runs need no approval."""
    decide = NodeRegistry().get_all()["jev-decide"]
    entry = model_pricing.load_pricing()["nodes"]["jev-decide"]
    default = model_pricing.estimate_node(entry, decide, {}, "typesafe")
    assert default["high"] == pytest.approx(0.0027) and default["plus"] == "input images"
    long = model_pricing.estimate_node(entry, decide, {"long_context": True}, "typesafe")
    assert long["high"] == pytest.approx(0.011)
    assert model_pricing.route_provider(decide, {"TYPESAFE_API_KEY": "set"}) == "typesafe"


def test_google_route_counts_reference_images_in_its_high_bound():
    """Gemini bills each reference image as input on every call (Pro: $0.0011
    per image, up to 14), so the spend gate's high bound includes them; fal's
    flat per-image price already does."""
    definitions = NodeRegistry().get_all()
    table = model_pricing.load_pricing()["nodes"]
    edit = definitions["nano-banana-fal-edit"]
    pro = {"model": "nano-banana-pro", "resolution": "1K", "num_images": 2}
    google = model_pricing.estimate_node(table["nano-banana-fal-edit"], edit, pro, "google")
    assert google["low"] == pytest.approx(0.268)
    assert google["high"] == pytest.approx(2 * (0.134 + 14 * 0.0011))
    fal = model_pricing.estimate_node(table["nano-banana-fal-edit"], edit, pro, "fal")
    assert fal["low"] == fal["high"] == pytest.approx(0.30)
    krea_pro = definitions["krea-image-google-nano-banana-pro"]
    google = model_pricing.estimate_node(table["krea-image-google-nano-banana-pro"], krea_pro,
                                         {"resolution": "4K"}, "google")
    assert (google["low"], google["high"]) == (pytest.approx(0.24), pytest.approx(0.24 + 14 * 0.0011))


def test_real_table_prices_veo_first_last_frame_on_vertex():
    flf = NodeRegistry().get_all()["veo-3-flf"]
    entry = model_pricing.load_pricing()["nodes"]["veo-3-flf"]
    assert model_pricing.route_provider(flf, {"GOOGLE_VERTEX_CREDENTIALS": "{}", "FAL_KEY": "k"}) == "google"
    default = model_pricing.estimate_node(entry, flf, {}, "google")
    assert default == {"currency": "usd", "low": 1.6, "high": 1.6}, "4 s at 720p with audio, $0.40/s"
    silent_4k = model_pricing.estimate_node(
        entry, flf, {"resolution": "4k", "duration": "8s", "generate_audio": False}, "google",
    )
    assert silent_4k["low"] == pytest.approx(3.2), "video only at 4K is $0.40/s"
    assert model_pricing.estimate_node(entry, flf, {}, "fal") is None


def test_run_multipliers_follow_the_nearest_batch_or_iterator():
    nodes = [
        {"id": "b", "definitionId": "batch", "params": {"items_text": "one\n\ntwo\nthree"}},
        {"id": "img", "definitionId": "nano-banana", "params": {}},
        {"id": "it", "definitionId": "iterator-image", "params": {"batch_size_cap": 4}},
        {"id": "img2", "definitionId": "nano-banana", "params": {}},
        {"id": "solo", "definitionId": "nano-banana", "params": {}},
    ]
    edges = [("b", "img"), ("img", "it"), ("it", "img2")]
    runs = model_pricing.run_multipliers(nodes, edges)
    assert runs["img"] == (3, 3)
    assert runs["img2"] == (1, 4)
    assert runs["solo"] == (1, 1)


def test_estimate_run_sums_priced_nodes_and_names_the_rest():
    definitions = NodeRegistry().get_all()
    pricing = {"nodes": {
        "nano-banana": {"currency": "usd", "per": "image", "rows": [{"match": {}, "price": 0.05}]},
        "gpt-image-2-edit": {"currency": "usd", "per": "image", "plus": "input images",
                             "rows": [{"match": {}, "price": [0.01, 0.2]}]},
    }}
    krea_id = next(k for k, d in definitions.items()
                   if d.get("apiProvider") == "krea"
                   and any(p.get("key") == "_kreaAuth" for p in d.get("params") or []))
    items = [
        {"id": "a", "definitionId": "nano-banana", "params": {}},
        {"id": "e", "definitionId": "gpt-image-2-edit", "params": {}},
        {"id": "c", "definitionId": "claude-chat", "params": {}},
        {"id": "k", "definitionId": krea_id, "params": {"_kreaAuth": "mcp"}},
        {"id": "t", "definitionId": "text-input", "params": {}},
    ]
    result = model_pricing.estimate_run(items, pricing, definitions, {}, {"a": (2, 2)})
    assert result["low"] == pytest.approx(0.11) and result["high"] == pytest.approx(0.3)
    assert result["priced"]["a"] == {"low": pytest.approx(0.1), "high": pytest.approx(0.1), "model": "nano-banana"}
    assert result["unpriced"] == ["c"] and result["plan"] == ["k"] and result["plus"] == ["input images"]
    nothing = model_pricing.estimate_run([items[2]], pricing, definitions, {})
    assert nothing["low"] is None and nothing["high"] is None and nothing["unpriced"] == ["c"]


# -- settings the rows can't see -----------------------------------------------

KLING_SHOTS = '[{"prompt": "a", "duration": "10"}]'


def test_kling_v3_multi_shot_runs_are_unpriced():
    """Kling bills shots that must sum to the duration, but neither fal nor
    Kling says what a mismatched sum costs, so only single-prompt runs are priced."""
    kling = NodeRegistry().get_all()["kling-v3"]
    entry = model_pricing.load_pricing()["nodes"]["kling-v3"]
    base = {"model": "standard", "generate_audio": True, "duration": "5"}
    assert model_pricing.estimate_node(entry, kling, {**base, "multi_prompt": KLING_SHOTS}) is None
    assert model_pricing.estimate_node(entry, kling, {**base, "multi_prompt": "   "}) is None
    single = model_pricing.estimate_node(entry, kling, {**base, "multi_prompt": ""})
    assert single["low"] == pytest.approx(0.63) and single["high"] == pytest.approx(0.63)
    assert model_pricing.estimate_node(entry, kling, base)["high"] == pytest.approx(0.63)
    assert model_pricing.estimate_node(entry, kling, {**base, "model": "pro"})["high"] == pytest.approx(0.84)


def test_krea_kling_multi_shot_runs_are_unpriced_by_param_or_by_wire():
    definitions = NodeRegistry().get_all()
    pricing = model_pricing.load_pricing()
    node_id = "krea-video-kling-kling-3-0"
    entry = pricing["nodes"][node_id]
    params = {"mode": "std", "generate_audio": False, "duration": 5}
    assert model_pricing.estimate_node(entry, definitions[node_id], params)["high"] == pytest.approx(0.42)
    shots = {**params, "multi_prompt": '[{"prompt": "a", "duration": 10}]'}
    assert model_pricing.estimate_node(entry, definitions[node_id], shots) is None
    # The handler copies a wired value over the param, so an empty param proves nothing.
    item = {"id": "k", "definitionId": node_id, "params": params}
    wired = model_pricing.wired_ports([item], [("text", "k", "multi_prompt"), ("img", "k", "start_image")])
    assert wired == {"k": {"multi_prompt", "start_image"}}
    result = model_pricing.estimate_run([item], pricing, definitions, {}, None, wired)
    assert result["unpriced"] == ["k"] and result["priced"] == {}
    plain = model_pricing.estimate_run([item], pricing, definitions, {}, None, {"k": {"start_image"}})
    assert plain["priced"]["k"]["high"] == pytest.approx(0.42)
    # Every generated Kling 3.0 row carries the guard, so a catalog refresh keeps it.
    assert all(row["match"].get("multi_prompt") == "" for row in entry["rows"])


@pytest.mark.parametrize("node_id", [
    "happy-wan", "happy-wan-prime",
    "krea-video-alibaba-wan-2-5", "krea-video-alibaba-wan-3-0", "krea-video-alibaba-wan-3-0-prime",
    "krea-video-black-forest-labs-flux-3-max",
    "krea-video-lightricks-ltx-video-2-19b", "krea-video-lightricks-ltx-video-2-5-fast",
    "krea-video-lightricks-ltx-video-2-5-pro", "krea-video-pixverse-pixverse-v7",
    "krea-video-sand-ai-magi-2", "krea-video-vidu-q3",
])
def test_krea_charges_nothing_extra_for_audio_on_these_models(node_id):
    """Krea's price list for these keys on resolution and duration only; it does
    list audio where it charges for it (Veo 3, Kling 3.0)."""
    definition = NodeRegistry().get_all()[node_id]
    entry = model_pricing.load_pricing()["nodes"][node_id]
    if "routes" in entry:
        entry = entry["routes"]["krea"]
    assert "generate_audio" not in model_pricing.priced_keys(entry)
    assert "doesn't vary with generate_audio" in entry["notes"]
    for row in entry["rows"]:
        settings = {key: value for key, value in row["match"].items()}
        with_audio = model_pricing.estimate_node(entry, definition, {**settings, "generate_audio": True})
        without = model_pricing.estimate_node(entry, definition, {**settings, "generate_audio": False})
        assert with_audio == without and with_audio is not None


# -- local nodes that call a provider ------------------------------------------

@pytest.mark.parametrize(("params", "priced_as"), [
    ({}, None), ({"mode": "heuristic"}, None), ({"mode": "opencv"}, None),
    ({"mode": "vision-llm"}, "unpriced"), ({"mode": ""}, "unpriced"), ({"mode": None}, "unpriced"),
    ({"mode": "bogus"}, "unpriced"),
])
def test_vision_llm_qc_runs_are_unpriced_and_local_modes_free(params, priced_as):
    definitions = NodeRegistry().get_all()
    for node_id in ("qc-loop-safety", "qc-frame-review", "qc-composited-look", "qc-camera-geometry"):
        item = {"id": "q", "definitionId": node_id, "params": params}
        result = model_pricing.estimate_run([item], model_pricing.load_pricing(), definitions,
                                            {"ANTHROPIC_API_KEY": "set"})
        assert result["priced"] == {} and result["plan"] == []
        assert result["unpriced"] == (["q"] if priced_as else [])


def test_is_local_means_no_provider_call():
    definitions = NodeRegistry().get_all()
    assert model_pricing.is_local(definitions["text-input"])
    assert not model_pricing.is_local(definitions["cinema-scene"])
    assert model_pricing.is_local(definitions["qc-loop-safety"])
    assert not model_pricing.is_local(definitions["qc-loop-safety"], {"mode": "vision-llm"})
    assert not model_pricing.is_local(definitions["nano-banana"])


@pytest.mark.parametrize("case", CASES["runCases"], ids=[c["name"] for c in CASES["runCases"]])
def test_route_table_run_estimate_matches_shared_cases(case):
    """A route-table run is priced on the route it takes, or reported
    unavailable with the reason; never priced on another route."""
    item = {"id": "n1", "definitionId": case["nodeId"], "params": case["params"], "name": "Node"}
    wired = {"n1": case["wiredCounts"]} if case.get("wiredCounts") else None
    result = model_pricing.estimate_run([item], CASES["pricing"], CASES["definitions"], case["apiKeys"], None, wired)
    expected = case["expected"]
    if expected["low"] is None:
        assert "n1" not in result["priced"]
    else:
        assert result["priced"]["n1"]["low"] == pytest.approx(expected["low"])
        assert result["priced"]["n1"]["high"] == pytest.approx(expected["high"])
    assert ("n1" in result["unavailable"]) is expected["unavailable"]
    assert ("n1" in result["plan"]) is expected["plan"]
    assert result["reasons"].get("n1") == expected["reason"]
    if expected["unavailable"]:
        assert "n1" in result["unpriced"]
        from services import node_route
        definition = CASES["definitions"][case["nodeId"]]
        routed = node_route.with_wired_blockers(definition, case["params"], case.get("wiredCounts") or {})
        assert result["unavailable"]["n1"] == node_route.route_unavailable(definition, routed, case["apiKeys"])["message"]


@pytest.mark.parametrize("case", CASES["routeEstimateCases"], ids=[c["name"] for c in CASES["routeEstimateCases"]])
def test_estimate_routes_matches_shared_cases(case):
    definition = CASES["definitions"][case["nodeId"]]
    result = model_pricing.estimate_routes(definition, case["params"], case.get("wired", []), CASES["pricing"])
    assert set(result) == set(case["expected"])
    for route_id, price in case["expected"].items():
        if price is None:
            assert result[route_id] is None, route_id
        else:
            assert result[route_id] == {"currency": "usd", "low": pytest.approx(price), "high": pytest.approx(price)}


def test_a_route_price_can_be_marked_unconfirmed():
    definition = CASES["definitions"]["table"]
    entry = CASES["pricing"]["nodes"]["table"]
    marked = {route["id"]: model_pricing.route_price_unconfirmed(entry, definition, route["id"])
              for route in definition["routes"]}
    assert marked == {"bfl": False, "fal": True, "replicate": False, "openrouter": False, "krea": False}
    assert model_pricing.route_price_unconfirmed(entry, definition, "nope") is False
    problems: list[str] = []
    model_pricing._validate_entry("x", {**entry["routes"]["fal"], "unconfirmed": "yes"}, definition, {}, problems,
                                  multi_route_ok=True)
    assert "x unconfirmed must be true or false" in problems


def test_one_row_can_be_marked_unconfirmed_on_its_own():
    """FLUX.2's fal route states Pro, Max and Flex exactly but not Flash or
    Klein: the mark follows the row the params price at."""
    definition = CASES["definitions"]["table"]
    entry = json.loads(json.dumps(CASES["pricing"]["nodes"]["table"]))
    bfl = entry["routes"]["bfl"]
    bfl["rows"][-1]["unconfirmed"] = True
    last = bfl["rows"][-1]["match"]
    assert model_pricing.route_price_unconfirmed(entry, definition, "bfl", last) is True
    others = [row["match"] for row in bfl["rows"][:-1] if row["match"] != last]
    assert others and all(model_pricing.route_price_unconfirmed(entry, definition, "bfl", match) is False
                          for match in others)
    problems: list[str] = []
    bfl["rows"][0]["unconfirmed"] = "yes"
    model_pricing._validate_entry("x", bfl, definition, {}, problems, multi_route_ok=True)
    assert "x row 0 unconfirmed must be true or false" in problems


def test_estimate_routes_is_empty_for_a_legacy_node():
    assert model_pricing.estimate_routes(CASES["definitions"]["dual"], {}, (), CASES["pricing"]) == {}


def test_route_table_price_keys_are_route_pricing_keys():
    definition = CASES["definitions"]["table"]
    assert model_pricing.route_price_keys(definition) == {
        "bfl": "bfl", "fal": "fal", "replicate-std": "replicate", "openrouter": "openrouter", "krea": "krea"}
    assert model_pricing.route_providers(definition) == {"bfl", "fal", "replicate", "openrouter", "krea"}
    # A legacy node keeps pricing by provider.
    assert model_pricing.route_price_keys(CASES["definitions"]["dual"]) == {"google": "google", "fal": "fal"}


def test_validation_ties_a_route_table_entry_to_its_route():
    good = CASES["pricing"]["nodes"]["table"]["routes"]
    bad_routes = {
        "replicate": good["replicate-std"],  # the route's provider, not its pricing key
        "fal": {**good["fal"], "provider": "bfl"},
    }
    bad = {"currencies": CASES["pricing"].get("currencies", {}),
           "nodes": {"table": {"routes": bad_routes}}}
    problems = "\n".join(model_pricing.validate_pricing(bad, CASES["definitions"]))
    assert "can't bill 'replicate'" in problems
    assert "provider must be 'fal' or left out" in problems
    assert "provider must be 'replicate'" not in problems


def test_wired_counts_counts_each_edge_into_a_port():
    items = [{"id": "k"}]
    edges = [("a", "k", "images"), ("b", "k", "images"), ("c", "k", "prompt"), ("d", "other", "images"), ("e", "k", None)]
    assert model_pricing.wired_counts(items, edges) == {"k": {"images": 2, "prompt": 1}}
    assert model_pricing.wired_ports(items, edges) == {"k": {"images", "prompt"}}


def test_price_variables_that_arent_params_are_validated():
    """(mode) takes only the three video modes; run-time quantities and the
    megapixel-second unit are known names, any other parenthesised name isn't."""
    definitions = CASES["definitions"]
    moded = CASES["pricing"]["nodes"]["moded"]
    bad = {"nodes": {
        "moded": {**moded, "rows": [{"match": {"(mode)": "x2v"}, "price": 0.1},
                                    {"match": {"(frames)": 1}, "price": 0.1},
                                    {"match": {"(references)": "8"}, "price": 0.1}]},
        "tooled": {**CASES["pricing"]["nodes"]["tooled"], "per": "pixel"},
    }}
    problems = "\n".join(model_pricing.validate_pricing(bad, definitions))
    assert "(mode) must be one of ('t2v', 'i2v', 'v2v')" in problems
    assert "(references) must be one of ('none', 'some')" in problems
    assert "matches unknown param '(frames)'" in problems
    assert "per must be one of" in problems
    assert model_pricing.validate_pricing({"nodes": {"moded": moded, "tooled": CASES["pricing"]["nodes"]["tooled"]}},
                                          definitions) == []


@pytest.mark.parametrize("wired, refs", [
    ((), "none"), (("prompt",), "none"), (("images",), "some"), (("images", "prompt"), "some"),
])
def test_references_reads_the_reference_image_port(wired, refs):
    assert model_pricing.references(wired) == refs


@pytest.mark.parametrize("wired, mode", [
    ((), "t2v"), (("prompt",), "t2v"), (("start_image",), "i2v"), (("keyframes",), "i2v"),
    (("end_image", "start_image"), "i2v"), (("start_video",), "v2v"), (("start_video", "keyframes"), "v2v"),
])
def test_video_mode_follows_the_wired_ports_like_the_bfl_client(wired, mode):
    assert model_pricing.video_mode(wired) == mode


# Krea 2 bills by k2BillingTier (Krea's OpenAPI x-krea-pricing, checked
# 2026-10-19): text to image, style references, moodboard.
KREA_2_TIERS = {
    "krea-2-generate": (0.03, 0.035, 0.04),
    "krea-image-krea-krea-2-medium": (0.03, 0.035, 0.04),
    "krea-image-krea-krea-2-large": (0.06, 0.065, 0.07),
    "krea-image-krea-krea-2-medium-turbo": (0.015, 0.0175, 0.02),
}


def _krea_2_estimate(node_id, params=None, wired=()):
    item = {"id": "n1", "definitionId": node_id, "params": params or {}, "name": "Node"}
    result = model_pricing.estimate_run([item], model_pricing.load_pricing(), NodeRegistry().get_all(),
                                        {"KREA_API_TOKEN": "set"}, None, {"n1": set(wired)} if wired else None)
    line = result["priced"].get("n1")
    return None if line is None else (round(line["low"], 6), round(line["high"], 6))


@pytest.mark.parametrize("node_id", sorted(KREA_2_TIERS))
def test_every_krea_2_node_is_priced_at_its_defaults(node_id):
    text, _, _ = KREA_2_TIERS[node_id]
    assert _krea_2_estimate(node_id) == (text, text)


@pytest.mark.parametrize("node_id", sorted(KREA_2_TIERS))
def test_a_krea_2_style_reference_bills_the_style_reference_tier(node_id):
    _, refs, board = KREA_2_TIERS[node_id]
    port = "style_images" if node_id == "krea-2-generate" else "image_style_references"
    assert _krea_2_estimate(node_id, wired=[port]) == (refs, refs)
    # A moodboard with style references bills the moodboard price, not both.
    if node_id == "krea-2-generate":
        assert _krea_2_estimate(node_id, {"moodboard_id": "mb-1"}, wired=[port]) == (board, board)
    else:
        # Typed into the field rather than wired: the same tier.
        typed = {"image_style_references": '[{"url": "https://x/a.png"}]'}
        assert _krea_2_estimate(node_id, typed) == (refs, refs)
        assert _krea_2_estimate(node_id, wired=[port, "moodboards"]) == (board, board)


def test_a_wired_board_on_krea_2_is_the_range_from_style_references_to_moodboard():
    # A Nebula board goes as style references, a Krea moodboard id as a moodboard.
    assert _krea_2_estimate("krea-2-generate", wired=["moodboard"]) == (0.035, 0.04)
    assert _krea_2_estimate("krea-2-generate", {"variant": "large"}) == (0.06, 0.06)
    assert _krea_2_estimate("krea-2-generate", {"variant": "large", "moodboard_id": "mb-1"}) == (0.07, 0.07)


def test_krea_2_loras_and_image_to_image_price_up_to_the_highest_tier():
    """Krea doesn't say which tier a LoRA or an image-to-image source bills,
    so those runs are the range from the tier their references give up to the
    moodboard tier, the highest Krea lists; an agent's limit checks the top."""
    styles = {"styles": '[{"id": "s", "strength": 1}]'}
    assert _krea_2_estimate("krea-image-krea-krea-2-medium", wired=["image_url"]) == (0.03, 0.04)
    assert _krea_2_estimate("krea-image-krea-krea-2-medium", styles) == (0.03, 0.04)
    assert _krea_2_estimate("krea-image-krea-krea-2-large", styles, wired=["image_style_references"]) == (0.065, 0.07)
    assert _krea_2_estimate("krea-image-krea-krea-2-medium-turbo", wired=["styles", "moodboards"]) == (0.02, 0.02)
    assert _krea_2_estimate("krea-2-generate", {"style_id": "st"}) == (0.03, 0.04)
    assert _krea_2_estimate("krea-2-generate", {"style_id": "st"}, wired=["moodboard"]) == (0.035, 0.04)
    # No Krea 2 row carries an `unconfirmed` flag nothing would show.
    table = model_pricing.load_pricing()["nodes"]
    assert not [row for node_id in KREA_2_TIERS for row in table[node_id]["rows"] if "unconfirmed" in row]


@pytest.mark.parametrize("node_id, params", [
    ("krea-2-generate", {"moodboard_id": "  "}),
    ("krea-2-generate", {"style_id": "\t\n"}),
    ("krea-image-krea-krea-2-medium", {"image_style_references": " "}),
    ("krea-image-krea-krea-2-large", {"moodboards": " ", "styles": "  "}),
    ("krea-image-krea-krea-2-medium-turbo", {"image_style_references": "\u001c"}),
])
def test_a_whitespace_only_krea_2_field_sends_nothing_so_bills_text_to_image(node_id, params):
    # handlers/krea.py strips moodboard_id/style_id; the gateway drops a
    # whitespace-only jsonParams field, so neither reaches Krea.
    text, _, _ = KREA_2_TIERS[node_id]
    assert _krea_2_estimate(node_id, params) == (text, text)


def test_whitespace_unset_applies_only_to_the_params_it_names():
    definition = {"id": "tiered", "apiProvider": "krea", "params": [{"key": "refs"}, {"key": "other"}],
                  "inputPorts": []}
    entry = {"currency": "usd", "per": "request", "checked": "2026-10-19",
             "sources": [{"url": "https://example.com", "quote": "x"}], "whitespaceUnset": ["refs"],
             "rows": [{"match": {"refs": "", "other": ""}, "price": 1}, {"match": {}, "price": 2}]}
    assert model_pricing.validate_pricing({"nodes": {"tiered": entry}}, {"tiered": definition}) == []
    assert model_pricing.estimate_node(entry, definition, {"refs": " \t"})["low"] == 1
    assert model_pricing.estimate_node(entry, definition, {"other": " "})["low"] == 2
    bad = {**entry, "whitespaceUnset": ["nope"]}
    assert any("whitespaceUnset names unknown param 'nope'" in p
               for p in model_pricing.validate_pricing({"nodes": {"tiered": bad}}, {"tiered": definition}))
    bad = {**entry, "whitespaceUnset": "refs"}
    assert any("whitespaceUnset must be a list" in p
               for p in model_pricing.validate_pricing({"nodes": {"tiered": bad}}, {"tiered": definition}))


def test_a_wired_port_variable_prices_a_wire_into_a_param_it_reads():
    definition = {"id": "tiered", "apiProvider": "krea", "params": [{"key": "refs"}],
                  "inputPorts": [{"id": "refs"}]}
    entry = {"currency": "usd", "per": "request", "checked": "2026-10-19",
             "sources": [{"url": "https://example.com", "quote": "x"}],
             "rows": [{"match": {"refs": "", "(wired refs)": "no"}, "price": 1},
                      {"match": {}, "price": 2}]}
    assert model_pricing.validate_pricing({"nodes": {"tiered": entry}}, {"tiered": definition}) == []
    assert model_pricing.estimate_node(entry, definition, {}, wired=["refs"])["low"] == 2
    assert model_pricing.estimate_node(entry, definition, {"refs": "a"})["low"] == 2
    assert model_pricing.estimate_node(entry, definition, {})["low"] == 1
    # A row that reads refs without (wired refs) leaves a wired run unpriced, as before.
    loose = {**entry, "rows": [{"match": {"refs": ""}, "price": 1}, *entry["rows"]]}
    assert model_pricing.estimate_node(loose, definition, {}, wired=["refs"]) is None
    bad = {**entry, "rows": [{"match": {"(wired refs)": "maybe", "(wired nope)": "yes"}, "price": 1}]}
    problems = model_pricing.validate_pricing({"nodes": {"tiered": bad}}, {"tiered": definition})
    assert any("must be one of ('yes', 'no')" in p for p in problems)
    assert any("unknown param '(wired nope)'" in p for p in problems)


def _shipped(node_id: str, params: dict, **kwargs) -> dict | None:
    return model_pricing.estimate_node(
        model_pricing.load_pricing()["nodes"][node_id], NodeRegistry().get_all()[node_id], params, **kwargs)


def test_gpt_image_1_edit_counts_every_image_it_asks_for():
    settings = {"model": "gpt-image-2.5-flare", "quality": "high", "size": "1024x1024"}
    one = _shipped("gpt-image-1-edit", settings)
    ten = _shipped("gpt-image-1-edit", {**settings, "n": 10})
    assert ten["low"] == pytest.approx(one["low"] * 10)
    assert ten["high"] == pytest.approx(one["high"] * 10)


def test_sound_effects_with_no_duration_show_the_range_the_model_can_pick():
    # duration_seconds: "at least 0.5 and at most 30. If set to None we will guess the optimal duration".
    unset = _shipped("elevenlabs-sfx", {})
    assert (unset["low"], unset["high"]) == (pytest.approx(0.001), pytest.approx(0.06))
    assert _shipped("elevenlabs-sfx", {"duration_seconds": 10})["high"] == pytest.approx(0.02)


def _priced_definition(params: list[dict], **entry) -> list[str]:
    base = {"currency": "usd", "per": "second", "rows": [{"match": {}, "price": 0.002}],
            "sources": [{"url": "https://example.com", "quote": "x"}], "checked": "2026-12-31"}
    return model_pricing.validate_pricing(
        {"nodes": {"node": {**base, **entry}}}, {"node": {"id": "node", "apiProvider": "fal", "params": params}})


def test_validation_catches_a_multiplier_that_can_be_unset():
    seconds = {"key": "seconds", "type": "float"}
    problem = "multiplyBy 'seconds' has no default"
    assert any(problem in line for line in _priced_definition([seconds], multiplyBy=["seconds"]))
    assert not _priced_definition([{**seconds, "default": 5}], multiplyBy=["seconds"])
    assert not _priced_definition([seconds], multiplyBy=["seconds"], defaults={"seconds": 5})
    assert not _priced_definition([seconds], multiplyBy=["seconds"], rows=[
        {"match": {"seconds": ""}, "price": [0.001, 0.06]}, {"match": {}, "price": 0.002}])


def test_validation_catches_an_output_count_the_price_ignores():
    count = {"key": "num_images", "type": "integer", "default": 1}
    assert any("doesn't count 'num_images'" in line for line in _priced_definition([count]))
    assert not _priced_definition([count], multiplyBy=["num_images"])


@pytest.mark.parametrize("fps, surcharge", [(24, 1), (12, 1), (30, 1.25), (25, 25 / 24), (60, 1.25), (50, 25 / 24)])
def test_bfl_upscale_range_covers_a_frame_rate_above_24(fps, surcharge):
    # BFL: "charges scale proportionally with frame rate"; clips over 30 fps keep every nth frame.
    size = {"width": 1024, "height": 1024, "seconds": 10, "frames": fps * 10}
    result = _shipped("flux-video-upscale", {"creativity": 0, "upscale_factor": 1}, route_provider="bfl", size=size)
    assert result["low"] == pytest.approx(0.35)
    assert result["high"] == pytest.approx(0.35 * surcharge)


def test_bfl_upscale_assumes_the_highest_rate_when_the_clip_has_no_frame_count():
    size = {"width": 1024, "height": 1024, "seconds": 10}
    result = _shipped("flux-video-upscale", {"creativity": 0, "upscale_factor": 1}, route_provider="bfl", size=size)
    assert result["high"] == pytest.approx(0.35 * 1.25)

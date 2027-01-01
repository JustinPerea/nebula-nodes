"""fal nodes whose Model setting picks between fal endpoints.

Each function takes the saved node and its inputs and returns the copy to send:
the endpoint for the chosen model, and only the fields that endpoint takes, in
the types it takes. The saved node is never changed. ``PLANNERS`` lists them by
node id; execution/sync_runner.py registers each one.

What every node here shares (``_settings``):

- A setting the chosen model hides (its ``visibleWhen``) is not sent, so a value
  left over from another model can't reach an endpoint that refuses it.
- A choice the chosen model doesn't offer (an option's ``visibleWhen``) stops
  the run before fal bills it, with a line that names the setting.
- Length and size are always sent. fal's own defaults differ from Nebula's
  (Seedance 2.6 picks a length up to 30 seconds), and the price shown is for
  Nebula's.

Request fields: fal's OpenAPI schemas
(https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=...), read 2026-12-31.
"""
from __future__ import annotations

import json
from typing import Any, Callable, Mapping

from execution.maker_routes import definition_for
from execution.person_line import with_person_line
from models.graph import GraphNode, PortValueDict
from services.node_route import all_param_definitions, match_value, visible_when_holds
from services.param_defaults import param_default

Inputs = dict[str, PortValueDict]
Plan = tuple[GraphNode, Inputs]

# What decides the price, and what fal requires (Kling's orientation): sent even
# when the node saved none.
_ALWAYS_SENT = ("duration", "resolution", "image_size", "character_orientation")


def _settings(node: GraphNode) -> tuple[str, dict[str, Any]]:
    """(model, params to send) for a node, without its ``model`` key."""
    definition = definition_for(node.definition_id)
    params = list(all_param_definitions(definition))
    values = dict(node.params)
    for param in params:
        key = param["key"]
        if values.get(key) in (None, ""):
            default = param_default(node.definition_id, key, node.params)
            if default is not None:
                values[key] = default
    model = str(values.get("model") or "")
    models = next(param for param in params if param["key"] == "model")
    model_names = {str(option["value"]): str(option["label"]) for option in models["options"]}
    if model not in model_names:
        raise with_person_line(
            ValueError(f"{node.definition_id} has no model {model!r}"),
            "This node’s model isn’t offered any more. Pick another one in “Model”, then run the node again.")
    sent = {key: value for key, value in node.params.items() if key not in ("model", "endpoint_id")}
    for param in params:
        key = param["key"]
        if key == "model":
            continue
        if not visible_when_holds(param.get("visibleWhen"), values):
            sent.pop(key, None)
            continue
        if key in _ALWAYS_SENT and values.get(key) not in (None, ""):
            sent[key] = values[key]
        for option in param.get("options") or []:
            if key in sent and match_value(option["value"]) == match_value(sent[key]) \
                    and not visible_when_holds(option.get("visibleWhen"), values):
                raise with_person_line(
                    ValueError(f"{model_names[model]} doesn't take {key} {sent[key]!r}"),
                    f"{model_names[model]} doesn’t offer {option['label']} in “{param['label']}”. "
                    "Pick another option, then run the node again.")
    return model, sent


def _wired(inputs: Mapping[str, PortValueDict], port: str) -> bool:
    entry = inputs.get(port)
    return entry is not None and bool(entry.value)


def _url(inputs: Mapping[str, PortValueDict], port: str) -> str:
    from handlers.fal_universal import _to_fal_url

    return _to_fal_url(str(inputs[port].value))


def _without(inputs: Mapping[str, PortValueDict], *ports: str) -> Inputs:
    return {port: value for port, value in inputs.items() if port not in ports}


def _plan(node: GraphNode, endpoint: str, params: dict[str, Any], inputs: Inputs) -> Plan:
    return node.model_copy(update={"params": {**params, "endpoint_id": endpoint}}), dict(inputs)


def _whole(params: dict[str, Any], key: str) -> None:
    """A length saved as "6" goes out as 6, where fal's schema wants an integer."""
    if isinstance(params.get(key), str) and params[key].isdigit():
        params[key] = int(params[key])


def _text(params: dict[str, Any], key: str) -> None:
    """A length saved as 5 goes out as "5", where fal's schema lists strings."""
    if isinstance(params.get(key), (int, float)):
        params[key] = f"{params[key]:g}"


RECRAFT = {
    "v4": "fal-ai/recraft/v4/text-to-image",
    "v4.1": "fal-ai/recraft/v4.1/text-to-image",
    "v4.1-pro": "fal-ai/recraft/v4.1/pro/text-to-image",
    "v4.1-flash-v2": "recraft/v4.1/flash/v2/text-to-image",
}


def recraft(node: GraphNode, inputs: Inputs) -> Plan:
    from execution.sync_runner import _apply_recraft_color_params

    model, params = _settings(node)
    routed, routed_inputs = _plan(node, RECRAFT[model], params, inputs)
    _apply_recraft_color_params(routed)
    return routed, routed_inputs


def kling_v3(node: GraphNode, inputs: Inputs) -> Plan:
    """Text to video, or image to video once a start image is connected.

    fal's text endpoint has no image fields, so a connected image was ignored
    there. The image endpoint takes ``start_image_url`` and ``end_image_url``,
    has no ``aspect_ratio`` (the start image sets it), and doesn't take an end
    image together with ``multi_prompt``."""
    model, params = _settings(node)
    shots = params.get("multi_prompt")
    if isinstance(shots, str):
        try:
            shots = json.loads(shots) if shots.strip() else None
        except ValueError:
            shots = None
    if shots:
        params["multi_prompt"] = shots
    else:
        params.pop("multi_prompt", None)
    start, end = _wired(inputs, "image"), _wired(inputs, "end_image")
    if end and not start:
        raise with_person_line(
            ValueError("Kling V3 needs a start image to use an end image"),
            "An end image needs a start image too. Connect both, then run the node again.")
    if end and shots:
        raise with_person_line(
            ValueError("Kling V3 doesn't take multi_prompt with an end image"),
            "Kling V3 can’t use an end image and “Multi-Shot” together. Disconnect the end image or clear “Multi-Shot”, "
            "then run the node again.")
    if start:
        params.pop("aspect_ratio", None)
        params["start_image_url"] = _url(inputs, "image")
    if end:
        params["end_image_url"] = _url(inputs, "end_image")
    mode = "image-to-video" if start else "text-to-video"
    return _plan(node, f"fal-ai/kling-video/v3/{model}/{mode}", params, _without(inputs, "image", "end_image"))


def kling_motion(node: GraphNode, inputs: Inputs) -> Plan:
    model, params = _settings(node)
    version = {"v3-pro": "v3", "v2.6-pro": "v2.6"}[model]
    return _plan(node, f"fal-ai/kling-video/{version}/pro/motion-control", params, inputs)


def wan_i2v(node: GraphNode, inputs: Inputs) -> Plan:
    model, params = _settings(node)
    endpoint = {"2.7": "fal-ai/wan/v2.7/image-to-video", "2.6": "wan/v2.6/image-to-video"}[model]
    if model == "2.6":
        _text(params, "duration")
    return _plan(node, endpoint, params, inputs)


def wan_r2v(node: GraphNode, inputs: Inputs) -> Plan:
    """Video 1 to 3 as one list: ``reference_video_urls`` on 2.7, ``video_urls`` on 2.6."""
    model, params = _settings(node)
    endpoint, field = {
        "2.7": ("fal-ai/wan/v2.7/reference-to-video", "reference_video_urls"),
        "2.6": ("wan/v2.6/reference-to-video", "video_urls"),
    }[model]
    if model == "2.6":
        _text(params, "duration")
    ports = ("video1", "video2", "video3")
    videos = [_url(inputs, port) for port in ports if _wired(inputs, port)]
    if videos:
        params[field] = videos
    return _plan(node, endpoint, params, _without(inputs, *ports))


def pixverse(node: GraphNode, inputs: Inputs) -> Plan:
    """V7 has a text and an image endpoint; the image one takes its shape from the image."""
    model, params = _settings(node)
    if model == "v4.5":
        if _wired(inputs, "image"):
            raise with_person_line(
                ValueError("PixVerse v4.5 takes text only on this node"),
                "PixVerse V4.5 makes video from text only. Disconnect the image or pick PixVerse V7 in “Model”, "
                "then run the node again.")
        _text(params, "duration")
        return _plan(node, "fal-ai/pixverse/v4.5/text-to-video", params, inputs)
    audio = params.pop("generate_audio", None)
    params["generate_audio_switch"] = audio if isinstance(audio, bool) else True
    if _wired(inputs, "image"):
        params.pop("aspect_ratio", None)
        return _plan(node, "pixverse/v7/image-to-video", params, inputs)
    return _plan(node, "pixverse/v7/text-to-video", params, inputs)


def seedance_i2v(node: GraphNode, inputs: Inputs) -> Plan:
    model, params = _settings(node)
    if model == "1.0-fast" and _wired(inputs, "end_image"):
        raise with_person_line(
            ValueError("Seedance 1.0 Pro Fast takes a start image only, not an end image"),
            "Seedance 1.0 Pro Fast can’t use an end image. Disconnect the end image or pick another model in “Model”, "
            "then run the node again.")
    endpoint = {
        "1.0": "fal-ai/bytedance/seedance/v1/pro/image-to-video",
        "1.0-fast": "fal-ai/bytedance/seedance/v1/pro/fast/image-to-video",
        "2.0-mini": "bytedance/seedance-2.0/mini/image-to-video",
    }[model]
    return _plan(node, endpoint, params, inputs)


def seedance_t2v(node: GraphNode, inputs: Inputs) -> Plan:
    model, params = _settings(node)
    endpoint = {
        "2.0": "bytedance/seedance-2.0/text-to-video",
        "2.6": "bytedance/seedance-2.6/text-to-video",
        "2.6-flash": "bytedance/seedance-2.6/flash/text-to-video",
    }[model]
    return _plan(node, endpoint, params, inputs)


def ltx_t2v(node: GraphNode, inputs: Inputs) -> Plan:
    """Over 10 seconds, LTX 2.3 Fast needs 1080p at 25 FPS, and LTX 2.5 Fast 720p
    or 1080p at 24 or 25 FPS (fal's duration field)."""
    model, params = _settings(node)
    _whole(params, "duration")
    _whole(params, "fps")
    seconds, fps = params.get("duration"), params.get("fps", 25)
    if isinstance(seconds, int) and seconds > 10:
        old = model == "2.3-fast"
        sizes, rates = (("1080p",), (25,)) if old else (("720p", "1080p"), (24, 25))
        if params.get("resolution") not in sizes or fps not in rates:
            raise with_person_line(
                ValueError(f"LTX {model} takes more than 10 seconds only at {sizes} and {rates} fps"),
                f"Over 10 seconds, LTX {'2.3 Fast needs 1080p and 25 FPS' if old else '2.5 Fast needs 720p or 1080p and 24 or 25 FPS'}. "
                "Change those settings or pick a shorter “Duration”, then run the node again.")
    endpoint = {
        "2.3-fast": "fal-ai/ltx-2.3/text-to-video/fast",
        "2.5-fast": "lightricks/ltx-2.5/text-to-video/fast",
        "2.5-pro": "lightricks/ltx-2.5/text-to-video/pro",
    }[model]
    return _plan(node, endpoint, params, inputs)


SEEDREAM = {
    "4.5": "fal-ai/bytedance/seedream/v4.5",
    "5.0-lite": "fal-ai/bytedance/seedream/v5/lite",
    "5.5": "bytedance/seedream/v5.5",
    "5-flash": "bytedance/seedream/v5/flash",
}


def seedream(node: GraphNode, inputs: Inputs) -> Plan:
    """Text to image, or edit once reference images are connected."""
    model, params = _settings(node)
    port = "images" if _wired(inputs, "images") else "image"  # "image": graphs from before the port took several
    raw = inputs[port].value if _wired(inputs, port) else []
    refs = [str(ref) for ref in (raw if isinstance(raw, list) else [raw]) if ref]
    if len(refs) > 10:
        # The edit endpoints use only the last ten without saying so.
        raise with_person_line(
            ValueError(f"Seedream accepts at most 10 reference images (received {len(refs)})"),
            f"Seedream takes at most 10 reference images, and {len(refs)} are connected. Disconnect the extra ones, "
            "then run the node again.")
    routed = _without(inputs, "image", "images")
    if refs:
        routed["images"] = PortValueDict(type="Image", value=refs)
    return _plan(node, f"{SEEDREAM[model]}/{'edit' if refs else 'text-to-image'}", params, routed)


PLANNERS: dict[str, Callable[[GraphNode, Inputs], Plan]] = {
    "recraft-v4-raster": recraft,
    "kling-v3": kling_v3,
    "kling-motion": kling_motion,
    "wan-2-6-i2v": wan_i2v,
    "wan-2-6-r2v": wan_r2v,
    "pixverse-v4-5": pixverse,
    "seedance-v1-5": seedance_i2v,
    "seedance-2-t2v": seedance_t2v,
    "ltx-2-3-fast-t2v": ltx_t2v,
    "seedream-4-5": seedream,
}

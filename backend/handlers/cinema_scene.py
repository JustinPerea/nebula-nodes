"""cinema-scene handler — multi-shot Soul Cinema orchestrator (async-poll).

Self-contained handler that, per shot, runs the Soul Cinema stack:

1. **Base / identity** — call the chosen base *edit* model (reference-edit:
   character refs condition identity) with ``{prompt + shot.prompt,
   image_urls = character.refImageUrls + shot.refImageUrls, image sizing}``.
   The base model is dispatched by REUSING the existing handler registry — we
   synthesize a ``GraphNode`` for the base model and invoke its registered
   closure exactly as ``execute_graph`` would. No new network channel.
   When a typed Character bundle is wired in, ``cinema.identity.expand_character``
   folds in the verbatim trait string, the per-use override layer
   (overridePrompt / overrideRefs / strengthOverride), reference views, and seed.
   The effective consistency strength is injected into the base params ONLY for
   a base model that exposes a real IP-adherence knob (``strength_param_for``);
   v1 reference-edit bases have none, so it is carried but not applied.
   Optional typed CameraRig inputs append labeled prompt guidance. ReferenceSet
   inputs append ordered role references with a legend of the actual image
   indexes. Combined references must fit the selected adapter's verified limit;
   they are never silently truncated.
2. **Color** — :func:`cinema.color.transfer_to_palette` with the shared palette
   (or the shot's ``overrides.palette``).
3. **Look** — :func:`cinema.look.apply_look` with the shared look (or the
   shot's ``overrides.look``).

The finished shot is written under ``OUTPUT_ROOT`` and mapped to that shot's
**dynamic output port** (port id derived from ``shot.id``). Per-shot isolation:
a shot that raises is recorded as ``status: 'error'`` and the scene continues;
the scene completes partially. Successful shots record a stable input hash;
execution caching and explicit single-shot reruns are owned by the graph engine.

License guard: the default base must be a commercial-OK model
(``seedream-4-5`` / ``nano-banana``); FLUX.1-dev is never used as the default.
"""

from __future__ import annotations

import copy
import hashlib
import json
from fractions import Fraction
from pathlib import Path
from typing import Any, Awaitable, Callable
from uuid import uuid4

from PIL import Image

from cinema.art_direction import (
    append_reference_guidance,
    camera_prompt_guidance,
    check_reference_cap,
    reference_cap_for,
    reference_items,
    validate_base_input_params,
)
from cinema.color import transfer_to_palette
from cinema.identity import expand_character, strength_param_for
from cinema.look import PRESETS, apply_look
from models.events import ExecutionEvent, ProgressEvent
from models.graph import GraphNode, PortValueDict
from services.file_access import require_allowed_path
from services.output import MAX_DOWNLOAD_BYTES, OUTPUT_ROOT, get_run_dir
from services.public_url import download_public_media
from execution.error_classifier import classify_error
from execution import person_line
from execution.person_line import is_job_failure, with_person_line
from execution.provider_status import card_line


_OUTPUTS_URL_PREFIX = "/api/outputs/"

# Commercial-OK default bases (reference-edit capable). FLUX.1-dev is a
# non-commercial license and must never be the default base.
_COMMERCIAL_OK_DEFAULT_BASES = {"seedream-4-5", "nano-banana", "nano-banana-fal-edit", "flux-kontext"}
_NONCOMMERCIAL_BASES = {"flux-1-dev", "flux.1-dev", "flux-dev"}
_DEFAULT_BASE_MODEL = "seedream-4-5"


def _output_port_id(shot_id: str) -> str:
    """Derive the dynamic output port id for a shot. Mirrors the frontend
    shotPortId() convention (constants/ports.ts) so the per-shot dynamic
    output ports, edges, and the executed-output keys all line up."""
    return f"shot_{shot_id}"


def _resolve_local_path(value: str) -> Path | None:
    """Resolve a served URL / absolute path to a real filesystem path, or None.

    Accepts ``/api/outputs/<rel>`` (sandboxed under OUTPUT_ROOT) and absolute
    filesystem paths. Mirrors ``handlers/style_reference.py``."""
    if not value:
        return None
    if value.startswith(_OUTPUTS_URL_PREFIX):
        rel = value[len(_OUTPUTS_URL_PREFIX):]
        candidate = (OUTPUT_ROOT / rel).resolve()
        try:
            candidate.relative_to(OUTPUT_ROOT.resolve())
        except ValueError:
            return None
        return candidate if candidate.exists() else None
    candidate = Path(value).expanduser()
    if candidate.is_absolute() and candidate.exists():
        return candidate
    return None


async def _load_image(value: str) -> Image.Image:
    """Load a base-model output value into a PIL image.

    The base handler may return a local path, a ``/api/outputs/<rel>`` served
    URL, or a remote ``http(s)`` URL (FAL). Resolve local refs against
    OUTPUT_ROOT; download remote URLs."""
    if value.startswith(("http://", "https://")):
        import io

        with io.BytesIO() as stream:
            await download_public_media(value, stream, max_bytes=MAX_DOWNLOAD_BYTES["Image"])
            stream.seek(0)
            with Image.open(stream) as image:
                return image.convert("RGB")
    local = _resolve_local_path(value)
    if local is None:
        raise ValueError(f"Base model output could not be resolved to an image: {value!r}")
    with Image.open(require_allowed_path(local)) as img:
        return img.convert("RGB")


def _save_output_image(img: Image.Image) -> str:
    run_dir = get_run_dir()
    out_path = run_dir / f"{uuid4().hex[:12]}.png"
    img.save(out_path, format="PNG")
    rel = out_path.resolve().relative_to(OUTPUT_ROOT.resolve())
    return f"{_OUTPUTS_URL_PREFIX}{rel}"


def _guard_base_model(base: dict[str, Any]) -> str:
    """Return one of the four explicitly supported image-edit base models.

    This is a security and billing boundary, not just a license preference:
    cinema dispatches its base through the global handler registry, which also
    contains paid World Labs handlers. An arbitrary registry key here would
    bypass top-level graph admission and invoke a nested provider POST.
    """
    model = str(base.get("model") or "").strip()
    if not model or model.lower() in _NONCOMMERCIAL_BASES:
        return _DEFAULT_BASE_MODEL
    normalized = model.lower()
    if normalized not in _COMMERCIAL_OK_DEFAULT_BASES:
        raise ValueError(
            f"Unsupported cinema base model '{model}'. Choose one of: "
            + ", ".join(sorted(_COMMERCIAL_OK_DEFAULT_BASES))
        )
    return normalized


def _shot_hash(
    base_model: str,
    prompt: str,
    image_urls: list[str],
    aspect_ratio: str,
    palette: dict[str, Any] | None,
    look: dict[str, Any] | None,
    extra_params: dict[str, Any],
) -> str:
    """Stable hash of everything that determines a shot's output."""
    payload = {
        "base_model": base_model,
        "prompt": prompt,
        "image_urls": image_urls,
        "aspect_ratio": aspect_ratio,
        "palette": palette or {},
        "look": look or {},
        "params": extra_params,
    }
    blob = json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16]


def _merge_palette(scene_palette: dict[str, Any] | None, override: dict[str, Any] | None) -> dict[str, Any] | None:
    """Shared palette with a shot's partial override applied on top."""
    if not scene_palette and not override:
        return None
    merged: dict[str, Any] = dict(scene_palette or {})
    if override:
        merged.update({k: v for k, v in override.items() if v is not None})
    return merged or None


def _merge_look(scene_look: dict[str, Any] | None, override: dict[str, Any] | None) -> dict[str, Any] | None:
    """Resolve shot ownership before the deterministic look stage.

    A known named shot preset owns its complete grade. Shared custom sliders
    and LUTs must not become explicit overrides of that bundle. Scalar/LUT
    values actually carried by the shot remain authoritative; partial overrides
    without a named preset retain the shared look.
    """
    if not scene_look and not override:
        return None
    named_preset = override.get("preset") if override else None
    owns_preset = isinstance(named_preset, str) and named_preset in PRESETS
    merged: dict[str, Any] = {} if owns_preset else dict(scene_look or {})
    if override:
        merged.update({k: v for k, v in override.items() if v is not None})
    return merged or None


# Nodes that read aspect ratio from `aspect_ratio` (snake_case), not `aspectRatio`.
_ASPECT_RATIO_SNAKE_BASES = frozenset({"nano-banana", "nano-banana-fal-edit", "flux-kontext"})


def _seedream_image_size(aspect_ratio: str, extra_params: dict[str, Any]) -> Any:
    """Use the actual Seedream image_size field; explicit recipe size wins.

    Both supported edit adapters accept these common enums or integer pixel
    dimensions. Custom ratios use a 4096px long side within their documented
    pixel area bounds, including Cinema's anamorphic 2.39:1 format.
    """
    selector = str(extra_params.get("model") or "4.5")
    enums = {
        "square_hd", "square", "portrait_4_3", "portrait_16_9",
        "landscape_4_3", "landscape_16_9", "auto_2K", "auto_4K",
    }
    if selector == "5.0-lite":
        enums.add("auto_3K")
    size = extra_params.get("image_size")
    if size not in (None, ""):
        if isinstance(size, str) and size in enums:
            return size
        if isinstance(size, dict):
            width, height = size.get("width"), size.get("height")
            if (
                type(width) is int and type(height) is int
                and 0 < width <= 14142 and 0 < height <= 14142
                and 2560 * 1440 <= width * height <= 4096 * 4096
            ):
                return {"width": width, "height": height}
        raise ValueError("Cinema Seedream image_size must be a supported size or valid width/height dimensions")
    common = {
        "1:1": "square_hd", "16:9": "landscape_16_9", "9:16": "portrait_16_9",
        "4:3": "landscape_4_3", "3:4": "portrait_4_3",
    }
    if aspect_ratio in common:
        return common[aspect_ratio]
    try:
        numerator, denominator = aspect_ratio.split(":")
        ratio = Fraction(numerator) / Fraction(denominator)
        if ratio <= 0:
            raise ValueError
        if ratio >= 1:
            width, height = 4096, round(4096 / ratio)
        else:
            width, height = round(4096 * ratio), 4096
    except (ValueError, ZeroDivisionError):
        raise with_person_line(
            ValueError("Cinema Seedream aspectRatio must be a positive width:height ratio"),
            "The aspect ratio isn’t written as width:height. Use positive numbers, like 16:9.") from None
    if not (0 < width <= 14142 and 0 < height <= 14142 and 2560 * 1440 <= width * height <= 4096 * 4096):
        raise with_person_line(
            ValueError("Cinema Seedream aspectRatio cannot fit supported image dimensions; use a less extreme ratio"),
            "That aspect ratio is too wide or too tall for Cinema Seedream. Choose a less extreme one.")
    return {"width": width, "height": height}


def _shot_reference_cap_line(base_model: str, count: int, cap: int) -> str:
    """The person's line for a shot over its base model's reference cap (design).
    It follows "Nebula couldn’t generate the shot because", so it opens with the
    base model's name; the exception keeps the specific text for agents."""
    from execution.maker_routes import definition_for

    try:
        name = person_line._without_aside(definition_for(base_model).get("displayName"))
    except ValueError:
        name = ""
    images = "reference image" if cap == 1 else "reference images"
    return (f"{name or 'The base model'} takes up to {cap} {images} and this shot has {count}. "
            "Remove some, or choose another base model. Nothing was sent.")


def _check_shot_reference_cap(base_model: str, image_urls: list[str], cap: int) -> None:
    """``check_reference_cap`` with the person's line on its refusal; the
    check, its limit and its exception are unchanged."""
    try:
        check_reference_cap(base_model, image_urls, cap)
    except ValueError as exc:
        with_person_line(exc, _shot_reference_cap_line(base_model, len(image_urls), cap))
        raise


def _build_base_node(
    base_model: str,
    prompt: str,
    image_urls: list[str],
    aspect_ratio: str,
    extra_params: dict[str, Any],
    node_id: str,
) -> tuple[GraphNode, dict[str, PortValueDict]]:
    """Synthesize a GraphNode + resolved-inputs dict for the base edit model.

    Use only the actual adapter input: Flux Kontext is singular, while Google
    Nano Banana and the FAL Nano Banana/Seedream edit routes are plural. Sending
    both fields to a schema-driven adapter can manufacture an unknown request
    field or silently lose references."""
    validate_base_input_params(extra_params)
    if base_model == "seedream-4-5":
        params = {**extra_params, "image_size": _seedream_image_size(aspect_ratio, extra_params)}
    else:
        aspect_key = "aspect_ratio" if base_model in _ASPECT_RATIO_SNAKE_BASES else "aspectRatio"
        params = {aspect_key: aspect_ratio, **extra_params}
    base_node = GraphNode(id=f"{node_id}__base", definitionId=base_model, params=params)

    inputs: dict[str, PortValueDict] = {
        "prompt": PortValueDict(type="Text", value=prompt),
    }
    if image_urls:
        if base_model == "flux-kontext":
            inputs["image"] = PortValueDict(type="Image", value=image_urls[0])
        else:
            inputs["images"] = PortValueDict(type="Image", value=list(image_urls))
    return base_node, inputs


def _seed_leaves_maker_route(
    base_model: str, aspect_ratio: str, extra_params: dict[str, Any], image_urls: list[str],
    api_keys: dict[str, str],
) -> bool:
    """True when the base runs on the maker's own API (the direct route) with
    ``extra_params`` but a ``seed`` would send it to the fal or Krea copy."""
    from execution.maker_routes import definition_for
    from services import node_route

    try:
        definition = definition_for(base_model)
    except ValueError:
        return False
    if not node_route.direct_keys(definition):
        return False
    def route(params: dict[str, Any]) -> str:
        # The same inputs the shot sends, read as the dual-route handler reads them.
        base, inputs = _build_base_node(base_model, "prompt", image_urls, aspect_ratio, params, "route")
        routed = node_route.with_wired_blockers(definition, base.params, node_route.filled_ports(inputs))
        return node_route.select_route(definition, routed, api_keys).kind

    return route(dict(extra_params)) == node_route.DIRECT and route({**extra_params, "seed": 0}) != node_route.DIRECT


def _extract_image_url(base_outputs: dict[str, Any]) -> str:
    """Pull the image value from a base handler's output dict."""
    image_port = base_outputs.get("image")
    if isinstance(image_port, dict) and image_port.get("value"):
        return str(image_port["value"])
    # Some handlers may key differently; fall back to the first Image-typed port.
    for port in base_outputs.values():
        if isinstance(port, dict) and port.get("type") == "Image" and port.get("value"):
            return str(port["value"])
    raise ValueError("Base model produced no image output")


async def handle_cinema_scene(
    node: GraphNode,
    inputs: dict[str, PortValueDict],
    api_keys: dict[str, str],
    emit: Callable[[ExecutionEvent], Awaitable[None]] | None = None,
) -> dict[str, Any]:
    """Orchestrate base -> color -> look per shot. See module docstring."""
    node._cinema_produced_outputs.clear()
    params = node.params or {}
    scene = params.get("scene") or {}
    if not isinstance(scene, dict):
        raise ValueError("cinema-scene needs a scene spec on params.scene")

    base = scene.get("base") or {}
    base_model = _guard_base_model(base)
    base_extra_params: dict[str, Any] = dict(base.get("params") or {})
    validate_base_input_params(base_extra_params)

    character = scene.get("character") or {}
    character_refs: list[str] = list(character.get("refImageUrls") or [])

    # character_refs may also arrive on the connected input port (multiple).
    # NOTE: this is the per-scene character_refs *config* (a list of Image
    # URLs) — DISTINCT from the typed `character` Character port below, which
    # carries a full CharacterBundle from the character node.
    char_refs_port = inputs.get("character_refs")
    if char_refs_port and char_refs_port.value:
        raw = char_refs_port.value
        if isinstance(raw, list):
            character_refs = [str(v) for v in raw if v] + character_refs
        else:
            character_refs = [str(raw)] + character_refs

    # The typed Character input port carries a CharacterBundle from the
    # character node ({type: 'Character', value: <bundle>}). When present, each
    # shot's base generation is expanded with the bundle's verbatim trait
    # string, reference views, and seed (see cinema.identity.expand_character).
    # When absent, behaviour is byte-identical to the no-Character path.
    char_port = inputs.get("character")
    bundle = char_port.value if char_port and char_port.value else None
    model_max_refs = reference_cap_for(base_model, base_extra_params)
    camera_port = inputs.get("camera_rig")
    camera_guidance = camera_prompt_guidance(camera_port.value if camera_port else None)
    references_port = inputs.get("reference_set")
    role_refs = reference_items(references_port.value if references_port else None)

    # Fail-fast capability guardrail (anti-FLORA): base_model + bundle are
    # scene-level constants, so if the bundle's stored views + the scene-level
    # character_refs already exceed the model's reference cap, every shot would
    # fail identically. Raise ONCE for the whole scene with the clear message
    # rather than emitting N duplicate per-shot errors. (Per-shot refs that
    # additionally push a single shot over the cap are still caught inside the
    # loop by Cinema's final adapter-limit check.)
    if bundle and not role_refs:
        scene_refs = expand_character(
            bundle,
            base_prompt="",
            override_refs=character_refs,
            # Cinema applies its own adapter limit below. In particular, the
            # original Gemini 2.5 limit is a conservative adapter policy, not
            # a claim about a vendor hard cap from the shared Character helper.
            model_max_refs=max(
                model_max_refs,
                len(bundle.get("referenceViews") or [])
                + len(bundle.get("overrideRefs") or []) + len(character_refs),
            ),
        )
        check_reference_cap(base_model, scene_refs["image_urls"], model_max_refs)

    scene_palette = scene.get("palette") or None
    scene_look = scene.get("look") or None
    aspect_ratio = str(scene.get("aspectRatio") or "16:9")
    base_prompt = str(scene.get("prompt") or "")

    shots = scene.get("shots") or []
    if not isinstance(shots, list):
        raise ValueError("cinema-scene scene.shots must be a list")

    # Lazily import the registry to dispatch the base model the same way
    # execute_graph does. Pass emit so streaming/poll progress flows through.
    from execution.sync_runner import get_handler_registry

    registry = get_handler_registry(emit=emit)
    base_handler = registry.get(base_model)

    outputs: dict[str, Any] = {}
    total = max(1, len(shots))

    for index, shot in enumerate(shots):
        if not isinstance(shot, dict):
            continue
        shot_id = str(shot.get("id") or f"shot{index}")
        port_id = _output_port_id(shot_id)
        base_node = None

        try:
            if base_handler is None:
                raise ValueError(
                    f"No handler registered for base model {base_model}"
                )

            shot_prompt = str(shot.get("prompt") or "")
            full_prompt = (f"{base_prompt} {shot_prompt}".strip()
                           if base_prompt else shot_prompt)

            shot_refs: list[str] = list(shot.get("refImageUrls") or [])

            overrides = shot.get("overrides") or {}
            palette = _merge_palette(scene_palette, overrides.get("palette"))
            look = _merge_look(scene_look, overrides.get("look"))

            # Fold in the Character bundle when present. With no bundle this is
            # a no-op: prompt == full_prompt, image_urls == character_refs +
            # shot_refs, seed == None (byte-identical to the pre-Character path).
            expanded = expand_character(
                bundle,
                base_prompt=full_prompt,
                override_refs=(character_refs + shot_refs),
                # Expand before applying Cinema's own adapter-limit wording.
                # Active role refs then deduplicate the combined image list;
                # the checked count is always the ACTUAL final delivery.
                model_max_refs=(
                    max(
                        model_max_refs,
                        len(bundle.get("referenceViews") or [])
                        + len(bundle.get("overrideRefs") or [])
                        + len(character_refs) + len(shot_refs),
                    ) if bundle else model_max_refs
                ),
            )
            full_prompt = expanded["prompt"]
            image_urls = expanded["image_urls"]
            if camera_guidance:
                full_prompt = (
                    full_prompt + "\n\n" + camera_guidance
                    if full_prompt else camera_guidance
                )
            full_prompt, image_urls = append_reference_guidance(full_prompt, image_urls, role_refs)
            # Applies even without a Character bundle; no adapter may silently
            # truncate the combined Character, shot and Reference Set images.
            _check_shot_reference_cap(base_model, image_urls, model_max_refs)

            # Inject the bundle's seed for deterministic identity — ONLY when a
            # bundle is present, so the existing seedless behaviour is untouched.
            #
            # Not on a maker route that takes no seed: when the base would run
            # on the maker's own API without the seed (Seedream 4.5 on the
            # person's BYTEPLUS_API_KEY: BytePlus documents no seed for it, so
            # the fal copy's seed is a blocker), the bundle seed would move
            # every shot to fal. The scene's price and readiness (model_pricing
            # cinema_scene_base) read the base params without it, so the shot
            # stays on the route they quoted; identity still comes from the
            # bundle's traits and reference views.
            shot_extra_params = dict(base_extra_params)
            if expanded["seed"] is not None and not _seed_leaves_maker_route(
                    base_model, aspect_ratio, shot_extra_params, image_urls, api_keys):
                shot_extra_params["seed"] = expanded["seed"]

            # An explicit per-shot seed override (set by the variations path in
            # /api/cinema/generate-shot) is AUTHORITATIVE — applied last so a
            # variation seed actually varies the image even when a Character
            # bundle is attached (the bundle seed above would otherwise pin it).
            seed_override = shot.get("_seedOverride")
            if seed_override is not None:
                try:
                    shot_extra_params["seed"] = int(seed_override)
                except (TypeError, ValueError):
                    pass

            # Apply the effective consistency strength HONESTLY: only when this
            # base model exposes a real IP-adherence param (strength_param_for).
            # For v1 reference-edit bases (nano-banana / seedream-4-5 /
            # flux-kontext) there is NO such knob, so the strength is carried in
            # the bundle but deliberately NOT injected — fabricating a param the
            # model ignores would be a silent no-op. See cinema.identity
            # MODEL_STRENGTH_PARAM. Only fires when a bundle is present
            # (expanded["strength"] is None on the no-character path).
            if expanded["strength"] is not None:
                strength_key = strength_param_for(base_model)
                if strength_key is not None:
                    shot_extra_params[strength_key] = expanded["strength"]

            # 1. Base / identity — reuse the registered base handler.
            base_node, base_inputs = _build_base_node(
                base_model, full_prompt, image_urls, aspect_ratio,
                shot_extra_params, node.id,
            )
            base_outputs = await base_handler(base_node, base_inputs, api_keys)
            base_image_value = _extract_image_url(base_outputs)
            img = await _load_image(base_image_value)

            # 2. Color (Soul HEX) — only when a palette with swatches is set.
            if palette and palette.get("swatches"):
                img = transfer_to_palette(
                    img,
                    palette.get("swatches") or [],
                    strength=float(palette.get("strength", 0.7) or 0.0),
                    method=str(palette.get("method", "lab-transfer")),
                )

            # 3. Look (film-look post).
            if look:
                img = apply_look(img, look)

            url = _save_output_image(img)
            shot_hash = _shot_hash(
                base_model, full_prompt, image_urls, aspect_ratio,
                palette, look, shot_extra_params,
            )
            shot["output"] = {"imageUrl": url, "status": "done", "hash": shot_hash}
            outputs[port_id] = {"type": "Image", "value": url}

        except Exception as exc:  # per-shot isolation — never abort the scene
            # `error` is the text agents read, word for word. The other fields
            # are how the Cinema panel reads the failure, the way a node card
            # reads its run error (PR #170, lib/nodeErrorCopy.ts).
            category, friendly, _retryable = classify_error(str(exc), job_failure=is_job_failure(exc))
            # The base node's own line, else the provider status line for the
            # provider's answer (design, PR #172), naming the provider the base called.
            card = card_line(exc, base_model, base_node.params if base_node is not None else {}, api_keys)
            fields = {"errorCategory": category, "errorFriendly": friendly,
                      "errorPerson": card.person, "errorProviderText": card.provider_text,
                      "errorProvider": card.provider, "errorRaw": str(exc)}
            shot["output"] = {"status": "error", "error": str(exc),
                              **{key: value for key, value in fields.items() if value}}
            outputs[port_id] = {"type": "Image", "value": None}

        # Mark each settled shot immediately: cancellation during a later
        # shot must not copy untouched snapshot outputs back into live state.
        node._cinema_produced_outputs[shot_id] = copy.deepcopy(shot["output"])

        if emit is not None:
            await emit(ProgressEvent(node_id=node.id, value=min((index + 1) / total, 1.0)))

    # Persist the updated shot statuses/outputs back onto the node spec so the
    # editor and canvas preview reflect per-shot results.
    scene["shots"] = shots
    node.params["scene"] = scene

    return outputs

from __future__ import annotations

import json
from functools import partial
from typing import Any, Awaitable, Callable

from models.graph import GraphNode, PortValueDict
from models.events import ExecutionEvent
# Single source of truth for hex/{r,g,b} color parsing lives in cinema.color.
# Re-exported here so existing imports (and the Recraft handler / its tests)
# keep working: `from execution.sync_runner import _parse_recraft_color`.
from cinema.color import _parse_recraft_color
from handlers.openai_image import handle_openai_image_generate
from handlers.openai_image_edit import handle_openai_image_edit
from handlers.google_gemini import handle_nano_banana, handle_lyria3, handle_gemini_tts, handle_gemini_embeddings
from handlers.elevenlabs import handle_elevenlabs_tts, handle_elevenlabs_dialogue, handle_elevenlabs_sfx, handle_elevenlabs_sts, handle_elevenlabs_isolation, handle_elevenlabs_dubbing, handle_elevenlabs_stt
from handlers.openai_audio import handle_openai_stt, handle_openai_translate, handle_openai_tts
from handlers.krea import (
    handle_krea_image_style_reference,
    handle_krea_moodboard,
    handle_krea_style,
    handle_krea_style_search,
)
from handlers.exa import handle_exa_contents, handle_exa_search
from handlers.jev_box import handle_jev_box
from handlers.jev_decide import handle_jev_decide
from handlers.jev_pick_best import handle_jev_pick_best
from handlers.moodboard import handle_moodboard_node
from handlers.paper_source import handle_paper_source
from execution.person_line import count_field, with_call_facts, with_person_line


SYNC_HANDLERS: dict[
    str,
    Callable[
        [GraphNode, dict[str, PortValueDict], dict[str, str]],
        Awaitable[dict[str, Any]],
    ],
] = {
    "paper-source": handle_paper_source,
    "gpt-image-1-generate": handle_openai_image_generate,
    "gpt-image-1-edit": handle_openai_image_edit,
    "nano-banana": handle_nano_banana,
    "elevenlabs-tts": handle_elevenlabs_tts,
    "elevenlabs-dialogue": handle_elevenlabs_dialogue,
    "elevenlabs-sfx": handle_elevenlabs_sfx,
    "elevenlabs-sts": handle_elevenlabs_sts,
    "elevenlabs-isolation": handle_elevenlabs_isolation,
    "elevenlabs-dubbing": handle_elevenlabs_dubbing,
    "elevenlabs-stt": handle_elevenlabs_stt,
    "openai-stt": handle_openai_stt,
    "openai-translate": handle_openai_translate,
    "openai-tts": handle_openai_tts,
    "lyria-3": handle_lyria3,
    "gemini-tts": handle_gemini_tts,
    "gemini-embeddings": handle_gemini_embeddings,
    "krea-image-style-reference": handle_krea_image_style_reference,
    "krea-moodboard": handle_krea_moodboard,
    "krea-style": handle_krea_style,
    "krea-style-search": handle_krea_style_search,
    "nebula-moodboard": handle_moodboard_node,
    "exa-search": handle_exa_search,
    "exa-contents": handle_exa_contents,
    "jev-decide": handle_jev_decide,
    "jev-pick-best": handle_jev_pick_best,
    "jev-box": handle_jev_box,
}


# Wrapper-only selector values for the fixed Nano Banana FAL nodes. Keep this
# routing out of fal_universal so arbitrary FAL schemas can still use a real
# input parameter named `model`.
NANO_BANANA_FAL_MODEL_ENDPOINTS: dict[str, str] = {
    "nano-banana": "fal-ai/nano-banana",
    "nano-banana-2": "fal-ai/nano-banana-2",
    "nano-banana-pro": "fal-ai/nano-banana-pro",
    "gemini-25-flash-image": "fal-ai/gemini-25-flash-image",
    "gemini-3-pro-image": "fal-ai/gemini-3-pro-image-preview",
}

# identity-edit's UI enums -> fal's and Google's dialect live with its routes
# (execution/maker_routes_google.py IDENTITY_EDIT_*_MAP).

HUNYUAN3D_PROMPT_MAX_CHARS = 1024

# The graph stores defaults for both sides of a dual-route node. FAL must only
# receive fields from its own schema; otherwise direct-only defaults such as
# rendering_speed=DEFAULT or resolution leak into FAL and cause a paid 422.
IDEOGRAM_FAL_PARAMS: dict[str, frozenset[str]] = {
    "ideogram-v4": frozenset(
        {
            "expansion_model",
            "image_size",
            "rendering_speed",
            "acceleration",
            "num_images",
            "seed",
            "enable_safety_checker",
            "output_format",
        }
    ),
    "ideogram-edit": frozenset(
        {"rendering_speed", "expand_prompt", "num_images", "seed"}
    ),
    "ideogram-remix": frozenset(
        {
            "strength",
            "image_size",
            "style",
            "negative_prompt",
            "rendering_speed",
            "expand_prompt",
            "num_images",
            "seed",
        }
    ),
    "ideogram-reframe": frozenset(
        {"image_size", "style", "rendering_speed", "num_images", "seed"}
    ),
    "ideogram-replace-background": frozenset(
        {"style", "rendering_speed", "expand_prompt", "num_images", "seed"}
    ),
    "ideogram-character": frozenset(
        {
            "negative_prompt",
            "num_images",
            "seed",
            "style",
            "image_size",
            "rendering_speed",
            "expand_prompt",
        }
    ),
    "ideogram-upscale": frozenset(
        {"resemblance", "detail", "seed", "expand_prompt"}
    ),
}


def _fal_wrapper_node(
    node: GraphNode,
    endpoint_id: str,
    *,
    internal_params: tuple[str, ...] = (),
) -> GraphNode:
    """Return a routed FAL node without mutating the persisted graph node."""
    params = dict(node.params)
    for key in internal_params:
        params.pop(key, None)
    params["endpoint_id"] = endpoint_id
    return node.model_copy(update={"params": params})


def _ideogram_fal_node(node: GraphNode, endpoint_id: str) -> GraphNode:
    """Build an immutable, route-filtered node for one fixed Ideogram FAL endpoint."""
    allowed = IDEOGRAM_FAL_PARAMS[node.definition_id]
    params = {key: value for key, value in node.params.items() if key in allowed}
    params["endpoint_id"] = endpoint_id
    return node.model_copy(update={"params": params})


def _validate_ideogram_fal_params(node: GraphNode) -> None:
    """Reject values that the current fixed FAL endpoint would bill then reject."""
    params = node.params
    speed = params.get("rendering_speed")
    if speed not in (None, "") and speed not in {"TURBO", "BALANCED", "QUALITY"}:
        raise ValueError(
            "Ideogram FAL rendering_speed must be TURBO, BALANCED, or QUALITY "
            f"(received {speed!r})"
        )

    num_images = params.get("num_images")
    max_images = 4 if node.definition_id == "ideogram-v4" else 8
    if num_images not in (None, "") and (
        isinstance(num_images, bool)
        or not isinstance(num_images, int)
        or not 1 <= num_images <= max_images
    ):
        raise with_person_line(ValueError(
            f"{node.definition_id} num_images must be an integer from 1 to {max_images} "
            f"(received {num_images!r})"
        ),
            f"Set {count_field(node.definition_id)} to a whole number from 1 to {max_images}.")

    if node.definition_id == "ideogram-v4":
        expansion = params.get("expansion_model")
        if expansion not in (None, "") and expansion not in {"None", "Medium", "Large"}:
            raise ValueError(
                "Ideogram V4 FAL expansion_model must be None, Medium, or Large "
                f"(received {expansion!r})"
            )
        acceleration = params.get("acceleration")
        if acceleration not in (None, "") and acceleration not in {
            "none", "low", "regular", "high"
        }:
            raise ValueError(
                "Ideogram V4 FAL acceleration must be none, low, regular, or high "
                f"(received {acceleration!r})"
            )

    if node.definition_id == "ideogram-remix":
        strength = params.get("strength")
        if strength not in (None, "") and (
            isinstance(strength, bool)
            or not isinstance(strength, (int, float))
            or not 0 <= strength <= 1
        ):
            raise ValueError(
                f"Ideogram Remix FAL strength must be from 0 to 1 (received {strength!r})"
            )

    if node.definition_id == "ideogram-upscale":
        for key in ("resemblance", "detail"):
            value = params.get(key)
            if value not in (None, "") and (
                isinstance(value, bool)
                or not isinstance(value, int)
                or not 1 <= value <= 100
            ):
                raise with_person_line(ValueError(
                    f"Ideogram Upscale FAL {key} must be an integer from 1 to 100 "
                    f"(received {value!r})"
                ),
                    f"Set “{key.capitalize()}” to a whole number from 1 to 100.")


def _nano_banana_fal_node(node: GraphNode, *, edit: bool) -> GraphNode:
    """Resolve a Nano Banana selector into an isolated per-run FAL node."""
    model = str(node.params.get("model", "nano-banana-2"))
    endpoint_id = NANO_BANANA_FAL_MODEL_ENDPOINTS.get(model, model)
    if not endpoint_id.startswith("fal-ai/"):
        endpoint_id = f"fal-ai/{endpoint_id}"
    if edit:
        endpoint_id = f"{endpoint_id}/edit"

    params = dict(node.params)
    aspect = str(params.get("aspect_ratio") or "")
    if model == "nano-banana-pro":
        if aspect in {"1:4", "4:1", "1:8", "8:1"}:
            params["aspect_ratio"] = "auto"
        if params.get("resolution") == "0.5K":
            params["resolution"] = "1K"
        params.pop("thinking_level", None)
    elif model != "nano-banana-2":
        if aspect in {"auto", "1:4", "4:1", "1:8", "8:1"}:
            params["aspect_ratio"] = "1:1"
        params.pop("resolution", None)
        params.pop("thinking_level", None)
        params.pop("enable_web_search", None)

    routed_node = node.model_copy(update={"params": params})
    return _fal_wrapper_node(routed_node, endpoint_id, internal_params=("model",))


def _apply_recraft_color_params(node: GraphNode) -> None:
    """Convert Recraft color params from string representation to FAL's expected format.

    FAL's Recraft V4 API expects:
    - colors: list[{r, g, b}]   (NOT comma-separated hex strings)
    - background_color: {r, g, b}  (NOT a hex string)

    The UI stores these as:
    - colors: JSON array string like '[{"r":255,"g":0,"b":0}]'
              OR comma-separated hex string like '#FF0000,#00FF00'
    - background_color: JSON object string like '{"r":255,"g":255,"b":255}'
                        OR a hex string like '#FFFFFF'

    Drops the param if the value is empty, unparseable, or produces no valid colors.
    """
    # --- colors ---
    raw_colors = node.params.get("colors")
    if raw_colors is not None:
        if isinstance(raw_colors, list):
            # Already a list — ensure each item is an {r,g,b} dict
            parsed = [c for c in (_parse_recraft_color(c) for c in raw_colors) if c]
            if parsed:
                node.params["colors"] = parsed
            else:
                node.params.pop("colors", None)
        else:
            s = str(raw_colors).strip()
            if not s:
                node.params.pop("colors", None)
            elif s.startswith("["):
                # JSON array
                try:
                    items = json.loads(s)
                    parsed = [c for c in (_parse_recraft_color(i) for i in items) if c]
                    if parsed:
                        node.params["colors"] = parsed
                    else:
                        node.params.pop("colors", None)
                except (json.JSONDecodeError, TypeError):
                    node.params.pop("colors", None)
            else:
                # Comma-separated hex strings: "#FF0000,#00FF00,#0000FF"
                parts = [p.strip() for p in s.split(",") if p.strip()]
                parsed = [c for c in (_parse_recraft_color(p) for p in parts) if c]
                if parsed:
                    node.params["colors"] = parsed
                else:
                    node.params.pop("colors", None)

    # --- background_color ---
    raw_bg = node.params.get("background_color")
    if raw_bg is not None:
        if isinstance(raw_bg, dict):
            result = _parse_recraft_color(raw_bg)
            if result:
                node.params["background_color"] = result
            else:
                node.params.pop("background_color", None)
        else:
            s = str(raw_bg).strip()
            if not s:
                node.params.pop("background_color", None)
            elif s.startswith("{"):
                try:
                    obj = json.loads(s)
                    result = _parse_recraft_color(obj)
                    if result:
                        node.params["background_color"] = result
                    else:
                        node.params.pop("background_color", None)
                except (json.JSONDecodeError, TypeError):
                    node.params.pop("background_color", None)
            else:
                result = _parse_recraft_color(s)
                if result:
                    node.params["background_color"] = result
                else:
                    node.params.pop("background_color", None)


def get_handler_registry(
    emit: Callable[[ExecutionEvent], Awaitable[None]] | None = None,
) -> dict[
    str,
    Callable[
        [GraphNode, dict[str, PortValueDict], dict[str, str]],
        Awaitable[dict[str, Any]],
    ],
]:
    registry = dict(SYNC_HANDLERS)
    from execution import maker_routes, maker_routes_google
    from handlers.krea_gateway import catalog_models, handle_krea_gateway
    for definition_id, model in catalog_models().items():
        if model.get("foldedInto"):
            # A route of a route-table node (scripts/sync-krea-catalog.py
            # FOLDED), not a node: route_clients registers that node.
            continue
        # Krea copies with a maker route (scripts/sync-krea-catalog.py
        # DIRECT_ROUTES) run on the maker's API when its key is set, unless
        # the node bills the Krea plan; otherwise the Krea gateway.
        gateway = partial(handle_krea_gateway, emit=emit)
        registry[definition_id] = maker_routes.krea_router(definition_id, gateway, emit=emit) or gateway
    from handlers.krea import (
        handle_krea_library_manage, handle_krea_moodboard_create, handle_krea_moodboard_search,
    )
    registry["krea-moodboard-search"] = partial(handle_krea_moodboard_search, emit=emit)
    registry["krea-moodboard-create"] = partial(handle_krea_moodboard_create, emit=emit)
    registry["krea-library-manage"] = partial(handle_krea_library_manage, emit=emit)
    from handlers.krea_export import handle_krea_3d_export
    registry["krea-3d-export"] = partial(handle_krea_3d_export, emit=emit)
    from handlers import krea_workspace
    for definition_id, handler in {
        "krea-job-history": krea_workspace.handle_krea_job_history,
        "krea-node-app": krea_workspace.handle_krea_node_app,
        "krea-files": krea_workspace.handle_krea_files,
        "krea-files-save": krea_workspace.handle_krea_files_save,
        "krea-nodes-workflow": krea_workspace.handle_krea_nodes_workflow,
        "krea-agent": krea_workspace.handle_krea_agent,
        "krea-desktop": krea_workspace.handle_krea_desktop,
        "krea-usage": krea_workspace.handle_krea_usage,
    }.items():
        registry[definition_id] = partial(handler, emit=emit)

    if emit is not None:
        from handlers.runway import handle_runway_video
        from handlers.anthropic_chat import handle_claude_chat
        from handlers.openai_chat import handle_openai_chat
        from handlers.google_gemini import handle_gemini_chat
        from handlers.openrouter import handle_openrouter_universal
        from handlers.replicate_universal import handle_replicate_universal
        from handlers.fal_universal import handle_fal_universal, handle_demucs
        from handlers.krea import handle_krea_generate, handle_krea_style_train
        from handlers.worldlabs import (
            handle_worldlabs_environment,
            handle_worldlabs_export,
        )

        async def _runway_video_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.runway import handle_runway_video
            return await handle_runway_video(node, inputs, api_keys, emit=emit)

        async def _runway_aleph_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.runway import handle_runway_aleph
            return await handle_runway_aleph(node, inputs, api_keys, emit=emit)

        async def _runway_image_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.runway import handle_runway_image
            return await handle_runway_image(node, inputs, api_keys, emit=emit)

        async def _runway_upscale_handler(node, inputs, api_keys):
            from handlers.runway import handle_runway_image_upscale
            return await handle_runway_image_upscale(node, inputs, api_keys, emit=emit)

        async def _runway_act_two_handler(node, inputs, api_keys):
            from handlers.runway import handle_runway_act_two
            return await handle_runway_act_two(node, inputs, api_keys, emit=emit)

        async def _runway_tts_handler(node, inputs, api_keys):
            from handlers.runway import handle_runway_tts
            return await handle_runway_tts(node, inputs, api_keys, emit=emit)

        async def _runway_sts_handler(node, inputs, api_keys):
            from handlers.runway import handle_runway_speech_to_speech
            return await handle_runway_speech_to_speech(node, inputs, api_keys, emit=emit)

        async def _runway_dubbing_handler(node, inputs, api_keys):
            from handlers.runway import handle_runway_voice_dubbing
            return await handle_runway_voice_dubbing(node, inputs, api_keys, emit=emit)

        async def _claude_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_claude_chat(node, inputs, api_keys, emit=emit)

        async def _openai_chat_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_openai_chat(node, inputs, api_keys, emit=emit)

        async def _gemini_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_gemini_chat(node, inputs, api_keys, emit=emit)

        async def _openrouter_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_openrouter_universal(node, inputs, api_keys, emit=emit)

        async def _replicate_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_replicate_universal(node, inputs, api_keys, emit=emit)

        async def _fal_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _krea_generate_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_krea_generate(node, inputs, api_keys, emit=emit)

        async def _krea_style_train_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            return await handle_krea_style_train(node, inputs, api_keys, emit=emit)

        async def _flux_ultra_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/flux-pro/v1.1-ultra")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _kling_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Pre-configured FAL node: inject the endpoint_id into params and route to fal-universal
            node.params.setdefault("endpoint_id", "fal-ai/kling-video/v2.1/pro/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _veo3_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Google first (Vertex, then the Gemini API), fal as the fallback.
            from handlers.veo import fal_veo_route, handle_veo, with_vertex_hint
            if api_keys.get("GOOGLE_VERTEX_CREDENTIALS") or api_keys.get("GOOGLE_API_KEY"):
                return await handle_veo(node, inputs, api_keys, emit=emit)
            routed_node, routed_inputs = fal_veo_route(node, inputs)
            try:
                return await handle_fal_universal(routed_node, routed_inputs, api_keys, emit=emit)
            except RuntimeError as exc:
                raise with_call_facts(RuntimeError(with_vertex_hint(str(exc))), exc) from exc

        async def _gemini_omni_flash_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.gemini_omni import handle_gemini_omni
            return await handle_gemini_omni(node, inputs, api_keys, emit=emit)

        async def _flux_schnell_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/flux/schnell")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _fast_sdxl_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/fast-sdxl")
            import json as _json
            for array_key in ("loras", "embeddings"):
                raw = node.params.get(array_key)
                if isinstance(raw, str):
                    stripped = raw.strip()
                    if not stripped:
                        node.params.pop(array_key, None)
                    else:
                        try:
                            node.params[array_key] = _json.loads(stripped)
                        except _json.JSONDecodeError:
                            node.params.pop(array_key, None)
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _flux_fill_inpaint_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/flux-pro/v1/fill")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _wan26_t2v_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            model = node.params.get("model", "2.6")
            if str(model) == "2.7":
                endpoint_id = "fal-ai/wan/v2.7/text-to-video"
            else:
                endpoint_id = "wan/v2.6/text-to-video"
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=("model",))
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _luma_ray2_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/luma-dream-machine/ray-2")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _ltx_video2_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/ltx-2/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _stable_audio_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Stable Audio 2.5 text-to-audio (music + SFX) via FAL. No new logic —
            # the universal handler maps the `prompt` input + params and parses the
            # audio output URL.
            node.params.setdefault("endpoint_id", "fal-ai/stable-audio-25/text-to-audio")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _ace_step_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # ACE-Step music+vocals via FAL. Param-only node — `tags` + `lyrics`
            # drive it (no `prompt` input, so the universal handler sends only the
            # params and never an unsupported `prompt` field). Audio output parsed
            # by _parse_fal_output.
            node.params.setdefault("endpoint_id", "fal-ai/ace-step")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _mmaudio_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # MMAudio V2 Foley via FAL: a video + an audio-prompt produce the same
            # video muxed with newly generated, synchronized audio. The universal
            # handler maps the `video` input (-> video_url) and `prompt` input and
            # parses the video output.
            node.params.setdefault("endpoint_id", "fal-ai/mmaudio-v2")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _demucs_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Demucs returns multiple stems -> dedicated handler (multi-output),
            # not the single-output universal handler.
            return await handle_demucs(node, inputs, api_keys, emit=emit)

        async def _sync_lipsync_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Audio-driven lipsync via FAL: Sync Labs (sync-3, v2-pro) + VEED.
            # All three take video_url + audio_url (mapped by the universal
            # handler from the `video` and `audio` input ports); only Sync
            # models accept sync_mode, so strip it for VEED to avoid a 422.
            model = node.params.get("model", "sync-3")
            if str(model) == "sync-lipsync-v2-pro":
                endpoint_id = "fal-ai/sync-lipsync/v2/pro"
                internal_params: tuple[str, ...] = ("model",)
            elif str(model) == "veed-lipsync":
                endpoint_id = "veed/lipsync"
                internal_params = ("model", "sync_mode")
            else:
                endpoint_id = "fal-ai/sync-lipsync/v3"
                internal_params = ("model",)
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=internal_params)
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        def _fal_endpoint(endpoint_id: str):
            """A fallback that sends the route-filtered copy to one fal endpoint."""
            async def _run(node, inputs, api_keys):
                return await handle_fal_universal(
                    _fal_wrapper_node(node, endpoint_id), inputs, api_keys, emit=emit)
            return _run

        async def _meshy_text_to_3d_fal(node, inputs, api_keys):
            # fal takes smart-topology too, with Meshy's limits; refuse before it bills.
            from handlers.meshy import check_smart_topology
            check_smart_topology(node.params)
            return await handle_fal_universal(
                _fal_wrapper_node(node, "fal-ai/meshy/v6/text-to-3d"), inputs, api_keys, emit=emit)

        # Prefer the direct Meshy API, fall back to fal. The router drops each
        # route's foreign params (fal used to receive ai_model, hd_texture,
        # remove_lighting and target_formats) and never mutates the node.
        async def _meshy_text_to_3d_direct(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_text_to_3d
            return await handle_meshy_text_to_3d(node, inputs, api_keys, emit=emit)

        async def _meshy_image_to_3d_direct(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_image_to_3d
            return await handle_meshy_image_to_3d(node, inputs, api_keys, emit=emit)

        _meshy_text_to_3d_handler = maker_routes.dual_route(
            direct=_meshy_text_to_3d_direct, fallback=_meshy_text_to_3d_fal,
        )
        _meshy_image_to_3d_handler = maker_routes.dual_route(
            direct=_meshy_image_to_3d_direct, fallback=_fal_endpoint("fal-ai/meshy/v6/image-to-3d"),
        )

        async def _meshy_multi_image_to_3d_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.meshy import handle_meshy_multi_image_to_3d
            return await handle_meshy_multi_image_to_3d(node, inputs, api_keys, emit=emit)

        async def _meshy_retexture_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.meshy import handle_meshy_retexture
            return await handle_meshy_retexture(node, inputs, api_keys, emit=emit)

        async def _meshy_rigging_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.meshy import handle_meshy_rigging
            return await handle_meshy_rigging(node, inputs, api_keys, emit=emit)

        async def _meshy_animate_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.meshy import handle_meshy_animate
            return await handle_meshy_animate(node, inputs, api_keys, emit=emit)

        async def _hunyuan3d_text_to_3d_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            prompt = inputs.get("prompt")
            if isinstance(prompt, PortValueDict) and isinstance(prompt.value, str):
                prompt_length = len(prompt.value)
                if prompt_length > HUNYUAN3D_PROMPT_MAX_CHARS:
                    raise with_person_line(ValueError(
                        "Hunyuan3D prompt exceeds FAL's 1024-character limit "
                        f"(received {prompt_length})."
                    ), f"Hunyuan3D on fal.ai takes a prompt of up to {HUNYUAN3D_PROMPT_MAX_CHARS:,} characters, and this one "
                        f"is {prompt_length:,}. Shorten it, then run the node again.")
            routed_node = _fal_wrapper_node(
                node,
                "fal-ai/hunyuan3d-v3/text-to-3d",
            )
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _hunyuan3d_image_to_3d_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            routed_node = _fal_wrapper_node(
                node,
                "fal-ai/hunyuan3d-v3/image-to-3d",
            )
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _remove_bg_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/imageutils/rembg")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _recraft_raster_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/recraft/v4/text-to-image")
            _apply_recraft_color_params(node)
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _recraft_svg_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/recraft/v4/text-to-vector")
            _apply_recraft_color_params(node)
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _kling_v3_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            model = node.params.get("model", "standard")
            if str(model).lower() == "pro":
                endpoint_id = "fal-ai/kling-video/v3/pro/text-to-video"
            else:
                endpoint_id = "fal-ai/kling-video/v3/standard/text-to-video"
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=("model",))
            mp = routed_node.params.get("multi_prompt")
            if isinstance(mp, str) and mp.strip():
                try:
                    routed_node.params["multi_prompt"] = json.loads(mp)
                except json.JSONDecodeError:
                    routed_node.params.pop("multi_prompt", None)
            elif mp == "":
                routed_node.params.pop("multi_prompt", None)
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _luma_ray2_i2v_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/luma-dream-machine/ray-2/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _wan26_i2v_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "wan/v2.6/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _minimax_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.minimax import handle_minimax_video
            return await handle_minimax_video(node, inputs, api_keys, emit=emit)

        async def _luma_ray2_flash_modify_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/luma-dream-machine/ray-2-flash/modify")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _wan26_r2v_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "wan/v2.6/reference-to-video")
            # Collate video1/video2/video3 ports into the video_urls array the API expects.
            # handle_fal_universal has no mapping for numbered video ports, so we inject
            # video_urls into params before calling it; the universal handler will forward
            # any param key whose value is not None/"" straight to the FAL payload.
            video_urls: list[str] = []
            from handlers.fal_universal import _to_fal_url
            for port_id in ("video1", "video2", "video3"):
                port_val = inputs.get(port_id)
                if port_val and port_val.value:
                    video_urls.append(_to_fal_url(str(port_val.value)))
            if video_urls:
                node.params["video_urls"] = video_urls
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _pixverse_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/pixverse/v4.5/text-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            model = node.params.get("model", "1.5")
            if str(model) == "1.0":
                endpoint_id = "fal-ai/bytedance/seedance/v1/pro/image-to-video"
            else:
                endpoint_id = "fal-ai/bytedance/seedance/v1.5/pro/image-to-video"
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=("model",))
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _topaz_image_upscale_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Topaz Image Upscale via FAL — closest substitute for Enhancor
            # skin-realism i2i (which has no BYOK-reachable API). The universal
            # handler maps `image` → image_url and `prompt` → prompt; Topaz
            # output {"image": {"url": ...}} is already parsed by _parse_fal_output.
            node.params.setdefault("endpoint_id", "fal-ai/topaz/upscale/image")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _kling_o3_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Route to Standard or Pro endpoint based on `model` param.
            # Both use the same param names (image_url + end_image_url), so the
            # universal handler's input mapping works for both tiers.
            model = node.params.get("model", "standard")
            if str(model).lower() == "pro":
                endpoint_id = "fal-ai/kling-video/o3/pro/image-to-video"
            else:
                endpoint_id = "fal-ai/kling-video/o3/standard/image-to-video"
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=("model",))
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _kling_pro_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.fal_universal import _to_fal_url
            model = node.params.get("model", "v2.6-pro")
            if str(model) == "v3-pro":
                endpoint_id = "fal-ai/kling-video/v3/pro/image-to-video"
            else:
                endpoint_id = "fal-ai/kling-video/v2.6/pro/image-to-video"
            params = dict(node.params)
            params.pop("model", None)
            params["endpoint_id"] = endpoint_id
            image_input = inputs.get("image")
            if image_input and image_input.value:
                params["start_image_url"] = _to_fal_url(str(image_input.value))
            end_image_input = inputs.get("end_image")
            if end_image_input and end_image_input.value:
                params["end_image_url"] = _to_fal_url(str(end_image_input.value))
            modified_inputs = {k: v for k, v in inputs.items() if k not in ("image", "end_image")}
            routed_node = node.model_copy(update={"params": params})
            return await handle_fal_universal(routed_node, modified_inputs, api_keys, emit=emit)

        async def _kling_o3_ref_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.fal_universal import _to_fal_url
            params = dict(node.params)
            params["endpoint_id"] = "fal-ai/kling-video/o3/pro/reference-to-video"
            image_input = inputs.get("image")
            if image_input and image_input.value:
                params["start_image_url"] = _to_fal_url(str(image_input.value))
            modified_inputs = {k: v for k, v in inputs.items() if k not in ("image",)}
            routed_node = node.model_copy(update={"params": params})
            return await handle_fal_universal(routed_node, modified_inputs, api_keys, emit=emit)

        async def _kling_motion_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/kling-video/v2.6/pro/motion-control")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _topaz_video_upscale_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/topaz/upscale/video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _grok_imagine_image_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "xai/grok-imagine-image")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _grok_imagine_image_edit_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "xai/grok-imagine-image/edit")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _veo3_flf_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            # Veo 3.1 First-Last Frame to Video via FAL. The endpoint expects
            # first_frame_url + last_frame_url (not image_url/end_image_url),
            # so we map the `image` and `end_image` input ports manually and
            # strip them from inputs to prevent the universal handler from
            # double-mapping to image_url/end_image_url.
            from handlers.fal_universal import _to_fal_url
            from handlers.veo import handle_veo_flf_vertex, with_vertex_hint

            if api_keys.get("GOOGLE_VERTEX_CREDENTIALS"):
                return await handle_veo_flf_vertex(node, inputs, api_keys, emit=emit)

            params = dict(node.params)
            params["endpoint_id"] = "fal-ai/veo3.1/first-last-frame-to-video"

            first_frame = inputs.get("image")
            if first_frame and first_frame.value:
                params["first_frame_url"] = _to_fal_url(str(first_frame.value))

            last_frame = inputs.get("end_image")
            if last_frame and last_frame.value:
                params["last_frame_url"] = _to_fal_url(str(last_frame.value))

            # Strip image/end_image from inputs so universal handler doesn't
            # also send image_url/end_image_url (would cause a FAL 422).
            modified_inputs = {
                k: v for k, v in inputs.items() if k not in ("image", "end_image")
            }

            routed_node = node.model_copy(update={"params": params})
            try:
                return await handle_fal_universal(routed_node, modified_inputs, api_keys, emit=emit)
            except RuntimeError as exc:
                raise with_call_facts(RuntimeError(with_vertex_hint(str(exc))), exc) from exc

        async def _ltx_23_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/ltx-2.3/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _grok_video_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.grok_video import handle_grok_video
            return await handle_grok_video(node, inputs, api_keys, emit=emit)

        async def _higgsfield_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.higgsfield import handle_higgsfield
            return await handle_higgsfield(node, inputs, api_keys, emit=emit)

        async def _nous_portal_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.nous_portal import handle_nous_portal_universal
            return await handle_nous_portal_universal(node, inputs, api_keys, emit=emit)

        registry["runway-video"] = _runway_video_handler
        registry["runway-aleph"] = _runway_aleph_handler
        registry["runway-image"] = _runway_image_handler
        registry["runway-upscale"] = _runway_upscale_handler
        registry["runway-act-two"] = _runway_act_two_handler
        registry["runway-tts"] = _runway_tts_handler
        registry["runway-sts"] = _runway_sts_handler
        registry["runway-dubbing"] = _runway_dubbing_handler
        registry["claude-chat"] = _claude_handler
        registry["gpt-4o-chat"] = _openai_chat_handler
        registry["gemini-chat"] = _gemini_handler
        registry["openrouter-universal"] = _openrouter_handler
        registry["replicate-universal"] = _replicate_handler
        registry["fal-universal"] = _fal_handler
        registry["nous-portal-universal"] = _nous_portal_handler
        registry["flux-1-1-ultra"] = _flux_ultra_handler
        registry["kling-v2-1"] = _kling_handler
        registry["veo-3"] = _veo3_handler
        registry["gemini-omni-flash"] = _gemini_omni_flash_handler
        registry["flux-schnell"] = _flux_schnell_handler
        registry["fast-sdxl"] = _fast_sdxl_handler
        registry["flux-fill-inpaint"] = _flux_fill_inpaint_handler
        registry["wan-2-6-t2v"] = _wan26_t2v_handler
        registry["luma-ray2-t2v"] = _luma_ray2_handler
        registry["ltx-video-2"] = _ltx_video2_handler
        registry["stable-audio-25"] = _stable_audio_handler
        registry["ace-step"] = _ace_step_handler
        registry["mmaudio-v2"] = _mmaudio_handler
        registry["demucs"] = _demucs_handler
        registry["sync-lipsync"] = _sync_lipsync_handler
        registry["meshy-text-to-3d"] = _meshy_text_to_3d_handler
        registry["meshy-image-to-3d"] = _meshy_image_to_3d_handler
        registry["meshy-multi-image-to-3d"] = _meshy_multi_image_to_3d_handler
        registry["meshy-retexture"] = _meshy_retexture_handler
        registry["meshy-rigging"] = _meshy_rigging_handler
        registry["meshy-animate"] = _meshy_animate_handler

        async def _meshy_remesh_handler(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_remesh
            return await handle_meshy_remesh(node, inputs, api_keys, emit=emit)

        async def _meshy_text_to_image_handler(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_text_to_image
            return await handle_meshy_text_to_image(node, inputs, api_keys, emit=emit)

        async def _meshy_image_to_image_handler(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_image_to_image
            return await handle_meshy_image_to_image(node, inputs, api_keys, emit=emit)

        async def _meshy_3d_print_handler(node, inputs, api_keys):
            from handlers.meshy import handle_meshy_3d_print
            return await handle_meshy_3d_print(node, inputs, api_keys, emit=emit)

        async def _quiver_generate_handler(node, inputs, api_keys):
            from handlers.quiver import handle_quiver_arrow_generate
            return await handle_quiver_arrow_generate(node, inputs, api_keys, emit=emit)

        async def _quiver_vectorize_handler(node, inputs, api_keys):
            from handlers.quiver import handle_quiver_arrow_vectorize
            return await handle_quiver_arrow_vectorize(node, inputs, api_keys, emit=emit)

        async def _style_reference_handler(node, inputs, api_keys):
            from handlers.style_reference import handle_style_reference
            return await handle_style_reference(node, inputs, api_keys, emit=emit)

        async def _cinema_color_handler(node, inputs, api_keys):
            from handlers.cinema_color import handle_cinema_color
            return await handle_cinema_color(node, inputs, api_keys, emit=emit)

        async def _cinema_look_handler(node, inputs, api_keys):
            from handlers.cinema_look import handle_cinema_look
            return await handle_cinema_look(node, inputs, api_keys, emit=emit)

        async def _cinema_scene_handler(node, inputs, api_keys):
            from handlers.cinema_scene import handle_cinema_scene
            return await handle_cinema_scene(node, inputs, api_keys, emit=emit)

        async def _character_handler(node, inputs, api_keys):
            from handlers.character_node import handle_character_node
            return await handle_character_node(node, inputs, api_keys, emit=emit)

        async def _video_edit_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.video_edit import handle_video_edit
            return await handle_video_edit(node, inputs, api_keys, emit=emit)

        async def _remotion_node_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.remotion_node import handle_remotion_node
            return await handle_remotion_node(node, inputs, api_keys, emit=emit)

        async def _duration_check_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.duration_check import handle_duration_check
            return await handle_duration_check(node, inputs, api_keys, emit=emit)

        async def _qc_loop_safety_handler(node, inputs, api_keys):
            from handlers.qc_loop_safety import handle_qc_loop_safety
            return await handle_qc_loop_safety(node, inputs, api_keys, emit=emit)

        async def _qc_frame_review_handler(node, inputs, api_keys):
            from handlers.qc_frame_review import handle_qc_frame_review
            return await handle_qc_frame_review(node, inputs, api_keys, emit=emit)

        async def _qc_composited_look_handler(node, inputs, api_keys):
            from handlers.qc_composited_look import handle_qc_composited_look
            return await handle_qc_composited_look(node, inputs, api_keys, emit=emit)

        async def _qc_camera_geometry_handler(node, inputs, api_keys):
            from handlers.qc_camera_geometry import handle_qc_camera_geometry
            return await handle_qc_camera_geometry(node, inputs, api_keys, emit=emit)

        async def _camera_rig_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.camera_rig import handle_camera_rig
            return await handle_camera_rig(node, inputs, api_keys, emit=emit)

        async def _reference_set_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            from handlers.reference_set import handle_reference_set
            return await handle_reference_set(node, inputs, api_keys, emit=emit)

        async def _camera_pose_handler(node, inputs, api_keys):
            from handlers.spatial import handle_camera_pose
            return await handle_camera_pose(node, inputs, api_keys, emit=emit)

        async def _camera_path_handler(node, inputs, api_keys):
            from handlers.spatial import handle_camera_path
            return await handle_camera_path(node, inputs, api_keys, emit=emit)

        async def _spatial_context_handler(node, inputs, api_keys):
            from handlers.spatial import handle_spatial_context
            return await handle_spatial_context(node, inputs, api_keys, emit=emit)

        async def _sensor_rig_handler(node, inputs, api_keys):
            from handlers.spatial import handle_sensor_rig
            return await handle_sensor_rig(node, inputs, api_keys, emit=emit)

        async def _spatial_value_validate_handler(node, inputs, api_keys):
            from handlers.spatial import handle_spatial_value_validate
            return await handle_spatial_value_validate(node, inputs, api_keys, emit=emit)

        registry["quiver-arrow-generate"] = _quiver_generate_handler
        registry["quiver-arrow-vectorize"] = _quiver_vectorize_handler
        registry["style-reference"] = _style_reference_handler
        registry["cinema-color"] = _cinema_color_handler
        registry["cinema-look"] = _cinema_look_handler
        registry["cinema-scene"] = _cinema_scene_handler
        registry["character"] = _character_handler
        registry["video-edit"] = _video_edit_handler
        registry["remotion-node"] = _remotion_node_handler
        registry["video-duration-check"] = _duration_check_handler
        registry["qc-loop-safety"] = _qc_loop_safety_handler
        registry["qc-frame-review"] = _qc_frame_review_handler
        registry["qc-composited-look"] = _qc_composited_look_handler
        registry["qc-camera-geometry"] = _qc_camera_geometry_handler
        registry["camera-rig"] = _camera_rig_handler
        registry["reference-set"] = _reference_set_handler
        registry["camera-pose"] = _camera_pose_handler
        registry["camera-path"] = _camera_path_handler
        registry["spatial-context"] = _spatial_context_handler
        registry["sensor-rig"] = _sensor_rig_handler
        registry["spatial-value-validate"] = _spatial_value_validate_handler

        registry["meshy-remesh"] = _meshy_remesh_handler
        registry["meshy-text-to-image"] = _meshy_text_to_image_handler
        registry["meshy-image-to-image"] = _meshy_image_to_image_handler
        registry["meshy-3d-print"] = _meshy_3d_print_handler
        registry["hunyuan3d-text-to-3d"] = _hunyuan3d_text_to_3d_handler
        registry["hunyuan3d-image-to-3d"] = _hunyuan3d_image_to_3d_handler
        registry["remove-background"] = _remove_bg_handler
        registry["recraft-v4-raster"] = _recraft_raster_handler
        registry["recraft-v4-svg"] = _recraft_svg_handler
        registry["kling-v3"] = _kling_v3_handler
        registry["luma-ray2-i2v"] = _luma_ray2_i2v_handler
        registry["wan-2-6-i2v"] = _wan26_i2v_handler
        registry["minimax-t2v"] = _minimax_handler
        registry["minimax-i2v"] = _minimax_handler
        registry["minimax-s2v"] = _minimax_handler
        registry["luma-ray2-flash-modify"] = _luma_ray2_flash_modify_handler
        registry["wan-2-6-r2v"] = _wan26_r2v_handler
        registry["pixverse-v4-5"] = _pixverse_handler
        registry["seedance-v1-5"] = _seedance_handler
        registry["topaz-image-upscale"] = _topaz_image_upscale_handler
        registry["kling-o3"] = _kling_o3_handler
        registry["kling-pro"] = _kling_pro_handler
        registry["kling-o3-ref"] = _kling_o3_ref_handler
        registry["kling-motion"] = _kling_motion_handler
        registry["topaz-video-upscale"] = _topaz_video_upscale_handler
        # Grok Imagine's fal copies run on xAI's own API when XAI_API_KEY is
        # set (execution/maker_routes_xai.py translates fal's params), else on fal.
        from execution import maker_routes_xai
        for _grok_id, _grok_fal in (("grok-imagine-image", _grok_imagine_image_handler),
                                    ("grok-imagine-image-edit", _grok_imagine_image_edit_handler)):
            registry[_grok_id] = maker_routes.dual_route(
                direct=maker_routes_xai.xai_image_for_fal, fallback=_grok_fal,
                translate=maker_routes_xai.fal_grok_image_to_xai,
            )
        registry["veo-3-flf"] = _veo3_flf_handler
        registry["ltx-2-3"] = _ltx_23_handler
        registry["grok-imagine-video"] = _grok_video_handler
        registry["higgsfield"] = _higgsfield_handler

        # Pre-configured FAL nodes
        async def _seedance2_t2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "bytedance/seedance-2.0/text-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance2_i2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "bytedance/seedance-2.0/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance2_r2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "bytedance/seedance-2.0/reference-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance2_fast_t2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "bytedance/seedance-2.0/fast/text-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance2_fast_i2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "bytedance/seedance-2.0/fast/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _flux_kontext_handler(node, inputs, api_keys):
            model = node.params.get("model", "base")
            if str(model).lower() == "max":
                endpoint_id = "fal-ai/flux-pro/kontext/max"
            else:
                endpoint_id = "fal-ai/flux-pro/kontext"
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=("model",))
            return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)

        async def _gpt_image_15_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/gpt-image-1.5")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _gpt_image_15_edit_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/gpt-image-1.5/edit")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        from handlers.openai_image_v2 import (
            handle_gpt_image_2_edit, handle_gpt_image_2_generate, handle_gpt_image_25_edit, handle_gpt_image_25_generate,
        )
        from services.output import get_run_dir

        async def _openai_image_2_generate_handler(node, inputs, api_keys):
            return await handle_gpt_image_2_generate(
                node, inputs, api_keys, emit=emit, run_dir=get_run_dir(),
            )

        async def _openai_image_2_edit_handler(node, inputs, api_keys):
            return await handle_gpt_image_2_edit(
                node, inputs, api_keys, emit=emit, run_dir=get_run_dir(),
            )

        async def _openai_image_25_generate_handler(node, inputs, api_keys):
            return await handle_gpt_image_25_generate(node, inputs, api_keys, emit=emit, run_dir=get_run_dir())

        async def _openai_image_25_edit_handler(node, inputs, api_keys):
            return await handle_gpt_image_25_edit(node, inputs, api_keys, emit=emit, run_dir=get_run_dir())

        async def _seedvr2_upscale_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/seedvr/upscale/image")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _clarity_upscaler_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/clarity-upscaler")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedvr_video_upscale_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/seedvr/upscale/video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedream45_handler(node, inputs, api_keys):
            model = node.params.get("model", "4.5")
            if str(model) != "5.0-lite" and node.params.get("image_size") == "auto_3K":
                # Switching from 5 Lite can retain its saved size. The 4.5 text
                # and edit schemas do not declare auto_3K; reject before billing
                # rather than silently changing the recipe or posting a 422.
                raise with_person_line(ValueError(
                    "Seedream 4.5 does not support image_size auto_3K; "
                    "choose a supported size or Seedream 5.0 Lite"
                ),
                    "Seedream 4.5 can’t make the Auto 3K size. Choose another size, or use Seedream 5.0 Lite.")
            images_input = inputs.get("images")
            raw_refs = images_input.value if images_input and images_input.value else None
            if not raw_refs:
                image_input = inputs.get("image")
                raw_refs = image_input.value if image_input and image_input.value else None
            refs = [str(ref) for ref in (raw_refs if isinstance(raw_refs, list) else [raw_refs]) if ref]
            if len(refs) > 10:
                # Both supported edit routes silently use only the last ten.
                # Reject before submission so explicit references cannot vanish.
                raise with_person_line(ValueError(
                    f"Seedream accepts at most 10 reference images (received {len(refs)})"
                ), f"Seedream takes at most 10 reference images, and {len(refs)} are connected. Disconnect the extra ones, then run the node again.")
            operation = "edit" if refs else "text-to-image"
            if str(model) == "5.0-lite":
                endpoint_id = f"fal-ai/bytedance/seedream/v5/lite/{operation}"
            else:
                endpoint_id = f"fal-ai/bytedance/seedream/v4.5/{operation}"
            # Seedream 5 Lite has no seed parameter in either exact route.
            # Preserve saved seeds on the source recipe without sending a
            # nonexistent determinism control to the provider.
            internal_params = ("model", "seed") if str(model) == "5.0-lite" else ("model",)
            routed_node = _fal_wrapper_node(node, endpoint_id, internal_params=internal_params)
            routed_inputs = dict(inputs)
            routed_inputs.pop("image", None)
            if refs:
                routed_inputs["images"] = PortValueDict(type="Image", value=refs)
            else:
                routed_inputs.pop("images", None)
            return await handle_fal_universal(routed_node, routed_inputs, api_keys, emit=emit)

        async def _esrgan_upscale_handler(
            node: GraphNode,
            inputs: dict[str, PortValueDict],
            api_keys: dict[str, str],
        ) -> dict[str, Any]:
            node.params.setdefault("endpoint_id", "fal-ai/esrgan")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _recraft_crisp_upscale_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/recraft/upscale/crisp")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _pika_i2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/pika/v2.2/image-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _hunyuan_video_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/hunyuan-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _elevenlabs_music_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/elevenlabs/music")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _wan_animate_move_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/wan/v2.2-14b/animate/move")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _wan_animate_replace_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/wan/v2.2-14b/animate/replace")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _kling_video_to_audio_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/kling-video/video-to-audio")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _seedance_1_0_t2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/bytedance/seedance/v1/pro/text-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _ltx_audio_to_video_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/ltx-2.3/audio-to-video")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _video_understanding_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/video-understanding")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _ltx_2_3_fast_t2v_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "fal-ai/ltx-2.3/text-to-video/fast")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        def _nano_banana_on_fal(*, edit: bool):
            async def _run(node, inputs, api_keys):
                routed_node = _nano_banana_fal_node(node, edit=edit)
                return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)
            return _run

        # Nano Banana's fal copies run on the Gemini API when GOOGLE_API_KEY is
        # set (execution/maker_routes.py translates fal's params), else on fal.
        _nano_banana_fal_handler = maker_routes.dual_route(
            direct=maker_routes.google_nano_banana, fallback=_nano_banana_on_fal(edit=False),
            translate=maker_routes.nano_banana_fal_to_google,
        )
        _nano_banana_fal_edit_handler = maker_routes.dual_route(
            direct=maker_routes.google_nano_banana, fallback=_nano_banana_on_fal(edit=True),
            translate=maker_routes.nano_banana_fal_to_google,
        )

        async def _identity_edit_on_fal(node, inputs, api_keys):
            # identity-edit = nano-banana-2/edit + optional Character-bundle
            # identity preservation (maker_routes_google.identity_edit_request
            # folds the bundle and refuses masks, the same on both routes).
            # handle_fal_universal maps the multi-image `images` port to the
            # endpoint's required `image_urls`.
            params, routed_inputs = maker_routes_google.identity_edit_request(node, inputs)
            params["endpoint_id"] = "fal-ai/nano-banana-2/edit"
            routed_node = node.model_copy(update={"params": params})
            return await handle_fal_universal(routed_node, routed_inputs, api_keys, emit=emit)

        # On the Gemini API (gemini-3.1-flash-image, the model fal's endpoint
        # runs) when GOOGLE_API_KEY is set, else on fal. A node `seed` isn't a
        # declared param (route filtering would drop it), but a saved one has
        # always beaten the Character bundle's seed on fal, so it is carried
        # to the fal route only; the Gemini API documents no image seed.
        async def _identity_edit_handler(node, inputs, api_keys):
            seed = node.params.get("seed")

            async def _on_fal(routed, routed_inputs, keys):
                if seed not in (None, ""):
                    routed = routed.model_copy(update={"params": {**routed.params, "seed": seed}})
                return await _identity_edit_on_fal(routed, routed_inputs, keys)

            route = maker_routes.dual_route(
                direct=maker_routes_google.google_identity_edit, fallback=_on_fal,
                translate=maker_routes_google.identity_edit_to_google,
            )
            return await route(node, inputs, api_keys)

        _identity_edit_handler.dual_route = True  # type: ignore[attr-defined]

        # Ideogram dual-route nodes: direct api.ideogram.ai when IDEOGRAM_API_KEY is
        # set, else FAL. Editing suite rides v3 on FAL (no v4 edit surfaces hosted
        # yet); the direct remix rides v4. Direct reframe needs `resolution` (the
        # FAL dialect uses `image_size`), so an unset resolution falls back to FAL.
        def _ideogram_router(direct_handler, fal_endpoint, *, require_param: str | None = None):
            async def _route(node, inputs, api_keys):
                use_direct = bool(api_keys.get("IDEOGRAM_API_KEY"))
                if use_direct and require_param and not node.params.get(require_param):
                    use_direct = False
                if use_direct:
                    routed_node = node.model_copy(update={"params": dict(node.params)})
                    return await direct_handler(routed_node, inputs, api_keys, emit=emit)
                routed_node = _ideogram_fal_node(node, fal_endpoint)
                _validate_ideogram_fal_params(routed_node)
                return await handle_fal_universal(routed_node, inputs, api_keys, emit=emit)
            return _route

        from handlers.ideogram import (
            expand_character_inputs,
            handle_ideogram_character,
            handle_ideogram_describe,
            handle_ideogram_edit,
            handle_ideogram_edit_prompt,
            handle_ideogram_layerize,
            handle_ideogram_magic_prompt,
            handle_ideogram_reframe,
            handle_ideogram_remix,
            handle_ideogram_remove_background,
            handle_ideogram_replace_background,
            handle_ideogram_train_model,
            handle_ideogram_transparent,
            handle_ideogram_upscale,
            handle_ideogram_v4_generate,
        )

        _ideogram_v4_handler = _ideogram_router(handle_ideogram_v4_generate, "ideogram/v4")
        _ideogram_edit_handler = _ideogram_router(handle_ideogram_edit, "fal-ai/ideogram/v3/edit")
        _ideogram_remix_handler = _ideogram_router(handle_ideogram_remix, "fal-ai/ideogram/v3/remix")
        _ideogram_reframe_handler = _ideogram_router(
            handle_ideogram_reframe, "fal-ai/ideogram/v3/reframe", require_param="resolution"
        )
        _ideogram_replace_bg_handler = _ideogram_router(
            handle_ideogram_replace_background, "fal-ai/ideogram/v3/replace-background"
        )
        _ideogram_upscale_handler = _ideogram_router(handle_ideogram_upscale, "fal-ai/ideogram/upscale")

        _ideogram_character_route = _ideogram_router(handle_ideogram_character, "fal-ai/ideogram/character")

        async def _ideogram_character_handler(node, inputs, api_keys):
            # Fold an attached Character bundle into prompt + reference_images for
            # BOTH routes (trait string verbatim, stored views first — identity.py).
            routed_node = node.model_copy(update={"params": dict(node.params)})
            expanded = expand_character_inputs(routed_node, inputs)
            refs = expanded.get("reference_images")
            if not refs or not refs.value:
                raise with_person_line(ValueError(
                    "Ideogram Character needs reference images — connect Character Refs "
                    "or attach a Character node"
                ), "Ideogram Character needs reference images. Connect “Character Refs” or a Character node, then run the node again.")
            raw_refs = refs.value if isinstance(refs.value, list) else [refs.value]
            reference_count = sum(1 for value in raw_refs if value)
            if reference_count != 1:
                raise with_person_line(ValueError(
                    "Ideogram Character supports exactly one character reference image per request "
                    f"(received {reference_count})"
                ), f"Ideogram Character takes one character reference image per request, and {reference_count} are "
                    "connected. Connect just one, then run the node again.")
            return await _ideogram_character_route(routed_node, expanded, api_keys)

        # Direct-only Ideogram capabilities (no FAL equivalents) — these require
        # IDEOGRAM_API_KEY and bind the engine's emit for progress events.
        def _ideogram_direct(handler):
            async def _run(node, inputs, api_keys):
                return await handler(node, inputs, api_keys, emit=emit)
            return _run

        _ideogram_describe_handler = _ideogram_direct(handle_ideogram_describe)
        _ideogram_magic_prompt_handler = _ideogram_direct(handle_ideogram_magic_prompt)
        _ideogram_transparent_handler = _ideogram_direct(handle_ideogram_transparent)
        _ideogram_remove_bg_handler = _ideogram_direct(handle_ideogram_remove_background)
        _ideogram_layerize_handler = _ideogram_direct(handle_ideogram_layerize)
        _ideogram_edit_prompt_handler = _ideogram_direct(handle_ideogram_edit_prompt)
        _ideogram_train_model_handler = _ideogram_direct(handle_ideogram_train_model)

        registry["seedance-2-t2v"] = _seedance2_t2v_handler
        registry["seedance-2-i2v"] = _seedance2_i2v_handler
        registry["seedance-2-r2v"] = _seedance2_r2v_handler
        registry["seedance-2-fast-t2v"] = _seedance2_fast_t2v_handler
        registry["seedance-2-fast-i2v"] = _seedance2_fast_i2v_handler
        registry["flux-kontext"] = _flux_kontext_handler
        # GPT Image's fal copies run on OpenAI's Images API when OPENAI_API_KEY
        # is set (execution/maker_routes_openai.py), else on fal.
        from execution import maker_routes_openai
        _openai_direct = maker_routes_openai.fal_direct(emit=emit)
        registry["gpt-image-1-5"] = maker_routes.dual_route(
            direct=_openai_direct, fallback=_gpt_image_15_handler,
            translate=maker_routes_openai.fal_gpt_image_to_openai(maker_routes_openai.GPT_IMAGE_15))
        registry["gpt-image-1-5-edit"] = maker_routes.dual_route(
            direct=_openai_direct, fallback=_gpt_image_15_edit_handler,
            translate=maker_routes_openai.fal_gpt_image_to_openai(maker_routes_openai.GPT_IMAGE_15))
        async def _gpt_image_2_fal_generate_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "openai/gpt-image-2")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        async def _gpt_image_2_fal_edit_handler(node, inputs, api_keys):
            node.params.setdefault("endpoint_id", "openai/gpt-image-2/edit")
            return await handle_fal_universal(node, inputs, api_keys, emit=emit)

        registry["gpt-image-2-generate"] = _openai_image_2_generate_handler
        registry["gpt-image-2-edit"] = _openai_image_2_edit_handler
        registry["gpt-image-2-5-generate"] = _openai_image_25_generate_handler
        registry["gpt-image-2-5-edit"] = _openai_image_25_edit_handler
        registry["gpt-image-2-fal-generate"] = maker_routes.dual_route(
            direct=_openai_direct, fallback=_gpt_image_2_fal_generate_handler,
            translate=maker_routes_openai.fal_gpt_image_to_openai(maker_routes_openai.GPT_IMAGE_2))
        registry["gpt-image-2-fal-edit"] = maker_routes.dual_route(
            direct=_openai_direct, fallback=_gpt_image_2_fal_edit_handler,
            translate=maker_routes_openai.fal_gpt_image_to_openai(maker_routes_openai.GPT_IMAGE_2))
        registry["seedvr2-upscale"] = _seedvr2_upscale_handler
        registry["clarity-upscaler"] = _clarity_upscaler_handler
        registry["seedvr-video-upscale"] = _seedvr_video_upscale_handler
        # Seedream 4.5 / 5.0 Lite on BytePlus ModelArk with BYTEPLUS_API_KEY,
        # else on fal (execution/maker_routes_byteplus.py).
        from execution import maker_routes_byteplus
        registry["seedream-4-5"] = maker_routes.dual_route(
            direct=maker_routes_byteplus.byteplus_seedream, fallback=_seedream45_handler,
            translate=maker_routes_byteplus.seedream_fal_to_byteplus,
        )
        registry["esrgan-upscale"] = _esrgan_upscale_handler
        registry["recraft-crisp-upscale"] = _recraft_crisp_upscale_handler
        registry["pika-i2v"] = _pika_i2v_handler
        registry["hunyuan-video"] = _hunyuan_video_handler
        registry["elevenlabs-music"] = _elevenlabs_music_handler
        # ElevenLabs Music (fal) and Runway's ElevenLabs TTS/STS/dubbing run on
        # ElevenLabs' own API with the person's key (maker_routes_elevenlabs).
        from execution import maker_routes_elevenlabs
        maker_routes_elevenlabs.register(registry, emit)
        registry["wan-animate-move"] = _wan_animate_move_handler
        registry["wan-animate-replace"] = _wan_animate_replace_handler
        registry["kling-video-to-audio"] = _kling_video_to_audio_handler
        registry["seedance-1-0-t2v"] = _seedance_1_0_t2v_handler
        # Seedance on BytePlus ModelArk with BYTEPLUS_API_KEY, else on fal
        # (execution/maker_routes_byteplus_seedance.py).
        from execution import maker_routes_byteplus_seedance as _seedance_routes
        for _seedance_id in ("seedance-2-t2v", "seedance-2-i2v", "seedance-2-r2v", "seedance-2-fast-t2v",
                             "seedance-2-fast-i2v", "seedance-v1-5", "seedance-1-0-t2v"):
            registry[_seedance_id] = maker_routes.dual_route(
                direct=partial(_seedance_routes.byteplus_seedance, emit=emit), fallback=registry[_seedance_id],
                translate=_seedance_routes.fal_to_byteplus,
            )
        registry["ltx-audio-to-video"] = _ltx_audio_to_video_handler
        registry["video-understanding"] = _video_understanding_handler
        registry["ltx-2-3-fast-t2v"] = _ltx_2_3_fast_t2v_handler
        registry["nano-banana-fal"] = _nano_banana_fal_handler
        registry["nano-banana-fal-edit"] = _nano_banana_fal_edit_handler
        registry["identity-edit"] = _identity_edit_handler
        registry["ideogram-v4"] = _ideogram_v4_handler
        registry["ideogram-edit"] = _ideogram_edit_handler
        registry["ideogram-remix"] = _ideogram_remix_handler
        registry["ideogram-reframe"] = _ideogram_reframe_handler
        registry["ideogram-replace-background"] = _ideogram_replace_bg_handler
        registry["ideogram-character"] = _ideogram_character_handler
        registry["ideogram-upscale"] = _ideogram_upscale_handler
        registry["ideogram-describe"] = _ideogram_describe_handler
        registry["ideogram-magic-prompt"] = _ideogram_magic_prompt_handler
        registry["ideogram-transparent"] = _ideogram_transparent_handler
        registry["ideogram-remove-background"] = _ideogram_remove_bg_handler
        registry["ideogram-layerize"] = _ideogram_layerize_handler
        registry["ideogram-edit-prompt"] = _ideogram_edit_prompt_handler
        registry["ideogram-train-model"] = _ideogram_train_model_handler
        registry["krea-2-generate"] = _krea_generate_handler
        registry["krea-style-train"] = _krea_style_train_handler
        # Bind the event sink with ``partial`` so the capability gate can
        # still prove the exact provider handler identity before execution.
        # An opaque wrapper would make a lookalike callable indistinguishable
        # from the audited Marble implementation.
        registry["worldlabs-environment"] = partial(
            handle_worldlabs_environment,
            emit=emit,
        )
        registry["worldlabs-world-export"] = partial(
            handle_worldlabs_export,
            emit=emit,
        )
        # Route-table nodes (definition `routes`): one handler over every
        # provider route, chosen by `_provider` or Auto (execution/route_clients.py).
        from execution import route_clients
        route_clients.register_route_nodes(registry, maker_routes._definitions(), emit)

    return registry

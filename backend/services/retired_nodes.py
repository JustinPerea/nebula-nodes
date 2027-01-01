"""Nodes whose provider models were shut down, and what saved graphs become.

A retired definition is removed from the catalog, so a saved graph that still
names it would fail to load. Every path that brings nodes into the graph
(boot restore, project snapshots, graph-file import, proposals) runs
``migrate_node`` first. The replacement is the one the provider names, and
the node's title says what happened, so the change is visible on the canvas.

Imagen 4 (all three models) was shut down by Google on 2026-08-17; Google
names Nano Banana 2.1 as the replacement
(https://ai.google.dev/gemini-api/docs/deprecations, checked 2026-10-10).

OpenAI shut down the Sora 2 API on 2026-09-24 and says "There is no one-to-one
replacement API" (https://developers.openai.com/api/docs/models/sora-2,
checked 2026-10-14); fal's sora-2 endpoints ran on it. Saved Sora 2 nodes
become Veo 3.1 Fast, the closest maker-direct match: text or first frame to
video with sound, at the same $0.10/s at 720p that Sora 2 listed. Sora 2 Pro
becomes Veo 3.1. Veo stops at 8 s, so a longer Sora clip becomes 8 s. The title
says what happened, and the retirement message names the other choices.

Some nodes stay but lose a model option (``RETIRED_PARAMS``):

- Veo 3.0, 3.0 Fast and 2.0 were shut down on 2026-06-30, so a saved ``veo-3``
  node on one of them moves to the matching Veo 3.1 model.
- The Gemini API shuts down its Veo 3.1 previews on 2026-10-22 and offers no
  GA Veo; Vertex AI serves the same models as ``veo-3.1-*-001``
  (https://ai.google.dev/gemini-api/docs/deprecations, checked 2026-10-14).
  The node now stores the Vertex IDs, so a saved preview ID is renamed. The
  model doesn't change, so this rename isn't date-gated.
- OpenAI shuts down ``gpt-image-1`` on 2026-10-23 and names
  ``gpt-image-2.5-sunburst`` or ``gpt-image-2.5-flare`` as the replacement
  (https://developers.openai.com/api/docs/deprecations, checked 2026-10-14).
  From that date a saved GPT Image node on it moves to Flare ("our fastest
  model for high-quality, everyday image generation") on the generate node and
  Sunburst ("for workflows where editing precision matters most") on the edit
  node. Its sizes and qualities all exist on 2.5. ``gpt-image-1.5`` and
  ``gpt-image-1-mini`` followed on 2026-12-01 and move the same way.
- Meshy retired ``meshy-5`` on 2026-10-10: "Switch to ``meshy-6-lite``, which
  takes the same parameters at the same credit cost"
  (https://docs.meshy.ai/en/api/changelog, read 2026-12-31). A saved Meshy node on
  it moves there. ``meshy-6``, where it moved before v0.2.1, costs 20 credits a
  mesh against 5.
- Meshy retires ``model_type: lowpoly`` on 2026-10-30 ("after that date it
  returns an error. Use ``smart-topology`` (Meshy T2) instead"). From that date
  a saved lowpoly node moves to smart-topology. Smart topology makes triangles
  only, at most 15,000 faces, so quad becomes triangle and a larger polycount
  becomes 15,000.
- The Gemini API shuts down ``gemini-2.5-flash-preview-tts``,
  ``gemini-2.5-pro-preview-tts`` and ``gemini-3.1-flash-tts-preview`` on
  2027-01-30 (moved from 2026-11-17) and names "gemini-3.8-flash-tts or
  gemini-3.8-flash-lite-tts"
  (https://ai.google.dev/gemini-api/docs/deprecations, checked 2026-12-31).
  From that date the 2.5 models move to 3.8 Flash TTS and 3.1 Flash moves to
  3.8 Flash-Lite TTS, which Google calls the "recommended replacement for
  gemini-3.1-flash-tts-preview". Voices are the same 30.

A migration for a shutdown that is still ahead is date-gated (``_today``):
until the shutdown the saved value keeps working and stays as it is. The
``RETIRED_PARAMS`` fixes also run on every run request and in the engine,
on node create/update, and in price estimates (``migrate_params``), so a
canvas opened before a shutdown and run after it sends the replacement.

Runway retired Gen-3 Alpha Turbo (``gen3a_turbo``) and Gen-4 Aleph
(``gen4_aleph``) on 2026-07-30 ("Requests that use these model identifiers
will fail", https://docs.dev.runwayml.com/llms-full.txt changelog, read
2026-10-14). Runway names Gen-4.5 or Gen-4 Turbo for Gen-3a and Aleph 2.0
(``aleph2``) for Gen-4 Aleph. ``veo3`` is no longer in Runway's
image_to_video / text_to_video request schema (openapi.json, same date; no
dated changelog entry). Saved ``runway-video`` nodes move gen3a_turbo to
gen4_turbo (both image-to-video only, same 2-10 s range, so a saved
image-to-video node keeps working; a text-only one gets the handler's "needs
an image" error) and veo3 to veo3.1. Saved ``runway-aleph`` nodes move to
aleph2. All of these shutdowns are past, so nothing is date-gated.

Some nodes weren't shut down but folded into a one-node-per-model node with
a provider switcher (``MERGED``, docs/PROVIDER-ROUTES.md). Nebula's three
synced Krea FLUX nodes (Flux 3 Video, Flux Video Edit, Flux Video Upscale on
Krea's gateway) became Krea routes on ``flux-3-video``, ``flux-video-edit``
and ``flux-video-upscale`` on 2026-10-15. A saved one loads as the new node
set to the Krea route (``_provider: "krea"``) with its ``_kreaAuth`` kept, so
the same provider bills it the same way (API token or plan) as before. The
person's title stays; values are renamed where the new node spells them
differently (``720p`` is ``hd``). The new nodes read the prompt and media
only from ports, so a value typed on the old node moves into a Text, Image or
Video Input node wired to that port (``migrate_graph``). The old nodes' Krea
job outputs (All videos, All artifacts, Job) have no counterpart; a
connection from one is dropped, and the load says which.

Two nodes retired an internal key instead (``RETIRED_PARAMS``, no date
gate). The Moodboard and Character nodes kept which saved asset they show in
``_moodboardId`` / ``_characterId``, with copies of its name, thumbnail and
counts for the card. Agents can't write internal keys, so they couldn't point
either node at anything. Since 2026-10-18 the id is the public ``moodboard`` /
``character`` param (services/agent_params.py) and the card reads the asset
itself, so a saved node's id moves to the public param (a value already there
wins) and the copies are dropped.

v0.2.1 (2026-12-31) added the shutdowns through March 15, 2027. A saved node
keeps its maker. Some of the makers' own replacements cost more; the message the
person reads says so, worked out from both prices for the node's settings
(services/move_costs.py):

- A node with a like-for-like replacement moves to it: LTX Video 2 to LTX 2.3,
  GPT Image 1.5 to GPT Image 2.5, and GPT Image 2 to GPT Image 2.5 from
  2027-02-10. Its connections move to the new port ids.
- A node with none becomes a sticky note (``_note``) that says what happened
  and what to use, with the prompt, settings, text, results and connections it
  held (``_kept_in_note``): OpenAI TTS,
  World Labs, Luma Ray 2, Pika 2.2, HunyuanVideo and eleven Krea nodes.
- A node that stays but loses a model moves in ``RETIRED_PARAMS``. The person
  is told when the project opens (``_param_notice``), since the title doesn't
  change.
"""
from __future__ import annotations

import json
import math
from datetime import date
from itertools import chain
from typing import Any, Callable, Iterable

from services.move_costs import cost_sentence
from services.selection_context import NOTE_RESULTS, NOTE_TEXTS, RETIRED_NOTE, is_secret_key


def _today() -> date:
    """Today, for date-gated migrations. Tests patch it."""
    return date.today()

IMAGEN_4_LABEL = "Nano Banana (was Imagen 4)"

# Imagen 4 aspect ratios all exist on Nano Banana 2.1. Its 1K/2K sizes too.
_IMAGEN_ASPECTS = {"1:1", "4:3", "3:4", "16:9", "9:16"}
_IMAGEN_SIZES = {"1K", "2K"}


def _from_imagen_4(params: dict[str, Any]) -> dict[str, Any]:
    migrated: dict[str, Any] = {"model": "gemini-nano-banana-2.1"}
    aspect = params.get("aspectRatio")
    if aspect in _IMAGEN_ASPECTS:
        migrated["aspect_ratio"] = aspect
    size = params.get("imageSize")
    if size in _IMAGEN_SIZES:
        migrated["imageSize"] = size
    # Frontend-internal keys (previews, notes) carry over unchanged.
    migrated.update({k: v for k, v in params.items() if k.startswith("_")})
    return migrated


SORA_2_LABEL = "Veo 3.1 Fast (was Sora 2)"
SORA_2_I2V_LABEL = "Veo 3.1 Fast (was Sora 2 Image-to-Video)"
_SORA_ALTERNATIVES = ("grok-imagine-video", "runway-video")


def _from_sora_2(params: dict[str, Any]) -> dict[str, Any]:
    pro = str(params.get("model") or "").lower() == "pro"
    migrated: dict[str, Any] = {"model": "veo-3.1-generate-001" if pro else "veo-3.1-fast-generate-001"}
    if params.get("aspect_ratio") in ("16:9", "9:16"):
        migrated["aspectRatio"] = params["aspect_ratio"]
    if params.get("resolution") in ("720p", "1080p"):
        migrated["resolution"] = params["resolution"]
    try:
        seconds = int(str(params.get("duration")).rstrip("s"))
    except ValueError:
        seconds = None
    if seconds is not None:
        migrated["duration"] = "4" if seconds <= 4 else "6" if seconds <= 6 else "8"
    migrated.update({k: v for k, v in params.items() if k.startswith("_")})
    return migrated


# Settings a note names in its own words; the rest use their saved key.
_NOTE_NAMES = {
    "instructions": "Voice instructions", "negative_prompt": "Negative prompt", "display_name": "World name",
    "existing_world_id": "World ID", "resume_operation_id": "Operation ID",
}


def _key_name(key: str) -> str:
    """A param key or port id as words: ``start_image`` and ``startImage`` are "Start image"."""
    words = "".join(f" {char.lower()}" if char.isupper() else char for char in key).replace("_", " ").replace("-", " ")
    words = " ".join(words.split())
    return words[:1].upper() + words[1:]


def _without_secrets(value: Any) -> Any:
    """A setting without the entries inside it that are named like a key, or private."""
    if isinstance(value, dict):
        return {key: _without_secrets(item) for key, item in value.items()
                if not is_secret_key(str(key)) and not str(key).startswith("_")}
    if isinstance(value, list):
        return [_without_secrets(item) for item in value]
    return value


def _setting_text(value: Any) -> str:
    """A saved setting as the note writes it; "" for one that was never set."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "On" if value else "Off"
    value = _without_secrets(value)
    text = value.strip() if isinstance(value, str) else (
        json.dumps(value, ensure_ascii=False, default=str) if isinstance(value, (dict, list)) else str(value))
    if text.lower().startswith(("http://", "https://")):
        text = text.replace("\n", "%0A")  # one line, so an agent's copy can drop its query whole
    if text in ("[]", "{}"):
        return ""
    # A file saved inside the project as data would fill the note with its bytes.
    return "a file saved inside the project" if "data:" in text and ";base64," in text else text


def _retirement_note(message: str):
    """Params for the note a retired node becomes when nothing replaces it: what
    happened, then every setting the node held. ``migrate_graph`` adds what the
    node made and what it was connected to (``_kept_in_note``)."""
    def params(old: dict[str, Any]) -> dict[str, Any]:
        content = message
        if prompt := _setting_text(old.get("prompt")):
            content += f"\n\nIts prompt was:\n{prompt}"
        settings = [
            f"{_NOTE_NAMES.get(key) or _key_name(key)}: {text}"
            for key, value in old.items()
            if isinstance(key, str) and key != "prompt" and not key.startswith("_") and not is_secret_key(key)
            and (text := _setting_text(value))
        ]
        if settings:
            content += "\n\nIts settings were:\n" + "\n".join(settings)
        return {"content": content, "color": "yellow", RETIRED_NOTE: True}
    return params


def _note(name: str, message: str, reason: str, use: str) -> dict[str, Any]:
    """A retired node with no like-for-like replacement: it becomes a sticky
    note. ``use`` finishes the error message ("Use …")."""
    return {
        "replacement": "sticky-note",
        "label": f"{name} was retired",
        "displayName": name,
        "params": _retirement_note(message),
        "reason": reason,
        "use": use,
        "inputs": {}, "outputs": {},
    }


def _renamed(rename: dict[str, str], values: dict[str, dict[Any, Any]] | None = None,
             *, defaults: dict[str, Any] | None = None, add: dict[str, Any] | None = None):
    """Params for a retired node whose replacement has the same settings:
    ``rename`` maps old keys to new ones, ``values`` maps old values.
    ``defaults`` are the old node's defaults (by old key), so a setting the
    file never stored still runs as it did, and never on a dearer new default."""
    values, defaults = values or {}, defaults or {}

    def params(old: dict[str, Any]) -> dict[str, Any]:
        migrated = dict(add or {})
        for before, after in rename.items():
            value = old.get(before)
            if value is None or value == "":
                value = defaults.get(before)
            if value is None:
                continue
            mapping = values.get(before, {})
            migrated[after] = mapping.get(value, value) if isinstance(value, (str, int, float)) else value
        migrated.update({key: value for key, value in old.items() if key.startswith("_")})
        return migrated
    return params


_WORLD_LABS_NOTE = (
    "World Labs shuts down its Marble API on January 8, 2027, so this node no longer runs. "
    "Save your files before then: World Labs says direct file links work through February 28, 2027."
)
_CHOOSE_VIDEO = "Add another video node, such as Veo 3.1 or Seedance 2.0."

# The Krea nodes whose routes left Krea's API (docs/developers/deprecations and
# api.krea.ai/openapi.json, read 2026-12-31): name, what happened, what to use.
_KREA_REMOVED: dict[str, tuple[str, str, str]] = {
    "krea-image-ideogram-ideogram-2-turbo": (
        "Ideogram 2.0A Turbo (Krea)", "Krea removed Ideogram 2.0A Turbo", "an Ideogram node"),
    "krea-image-openai-gpt-image": (
        "ChatGPT Image (Krea)", "Krea removed ChatGPT Image", "GPT Image 2.5 Flare (Krea) or GPT Image 2.5"),
    "krea-enhance-topaz-wonder-35-enhance": (
        "Topaz Wonder 3.5 (Krea)", "Krea removed Topaz Wonder 3.5", "another Krea upscaler"),
    "krea-video-alibaba-wan-2-1": (
        "Wan 2.1 (Krea)", "Krea removed Wan 2.1", "a newer Wan node"),
    "krea-video-google-veo-2": ("Veo 2 (Krea)", "Krea removed Veo 2", "Veo 3.1"),
    "krea-video-google-veo-3": ("Veo 3 (Krea)", "Krea removed Veo 3", "Veo 3.1"),
    "krea-video-google-veo-3-fast": ("Veo 3 Fast (Krea)", "Krea removed Veo 3 Fast", "Veo 3.1 Fast"),
    "krea-video-luma-ray-2": ("Ray 2 (Krea)", "Krea removed Ray 2", "another video node"),
    "krea-enhance-topaz-starlight-precise": (
        "Topaz Starlight Precise (Krea)", "Krea removed Topaz Starlight Precise", "another Krea video upscaler"),
    "krea-enhance-topaz-astra": (
        "Topaz Astra (Krea)", "Krea removed Topaz Astra", "another Krea video upscaler"),
    "krea-3d-tencent-hunyuan3d-2-1": (
        "Hunyuan3D-2.1 (Krea)", "Krea removed Hunyuan3D-2.1", "a newer Hunyuan3D node"),
}

# GPT Image 1.5 and 2 move to GPT Image 2.5, not 2.6. OpenAI names either
# generation as the replacement for 1.5 and 2.6 for GPT Image 2, but 2.6 costs
# more at Low (824 against 196 image tokens at 1024 x 1024) and a saved project
# must not start to cost more; 2.5 costs the same or less at every quality
# (developers.openai.com/api/docs/guides/image-generation, read 2026-12-31).
_GPT_IMAGE_REASON = "OpenAI shut down {name} on {day}"
# fal's size presets for GPT Image 2, as the OpenAI size with the same shape.
# 512 x 512 and the 16:9 presets are under OpenAI's 655,360-pixel minimum.
_FAL_GPT_IMAGE_2_SIZES = {
    "square_hd": "1024x1024", "square": "1024x1024", "portrait_4_3": "1024x1536", "landscape_4_3": "1536x1024",
    "portrait_16_9": "1024x1536", "landscape_16_9": "1536x1024",
}


GPT_IMAGE_2_SHUTDOWN = date(2027, 2, 10)

RETIRED: dict[str, dict[str, Any]] = {
    "imagen-4-generate": {
        "replacement": "nano-banana",
        "label": IMAGEN_4_LABEL,
        "displayName": "Imagen 4",
        "params": _from_imagen_4,
        "reason": "Google shut down Imagen 4 on 2026-08-17",
    },
    "sora-2": {
        "replacement": "veo-3",
        "label": SORA_2_LABEL,
        "displayName": "Sora 2 (sunsets Sep '26)",
        "params": _from_sora_2,
        "reason": "OpenAI shut down the Sora 2 API on 2026-09-24 and names no replacement",
        "alternatives": _SORA_ALTERNATIVES,
    },
    "sora-2-i2v": {
        "replacement": "veo-3",
        "label": SORA_2_I2V_LABEL,
        "displayName": "Sora 2 Image-to-Video",
        "params": _from_sora_2,
        "reason": "OpenAI shut down the Sora 2 API on 2026-09-24 and names no replacement",
        "alternatives": _SORA_ALTERNATIVES,
    },
    "openai-tts": _note(
        "OpenAI TTS",
        "OpenAI shuts down its text-to-speech models on January 6, 2027, so this node no longer runs. "
        "Use ElevenLabs TTS or Gemini TTS.",
        "OpenAI shuts down its text-to-speech models on January 6, 2027", "ElevenLabs TTS or Gemini TTS"),
    "worldlabs-environment": _note(
        "World Labs Environment", _WORLD_LABS_NOTE,
        "World Labs shuts down its Marble API on January 8, 2027", "another 3D node"),
    "worldlabs-world-export": _note(
        "World Labs Export", _WORLD_LABS_NOTE,
        "World Labs shuts down its Marble API on January 8, 2027", "another 3D node"),
    "luma-ray2-t2v": _note("Luma Ray 2", f"fal removed Luma Ray 2, so this node no longer runs. {_CHOOSE_VIDEO}",
                           "fal removed Luma Ray 2", "another video node"),
    "luma-ray2-i2v": _note("Luma Ray 2 I2V", f"fal removed Luma Ray 2, so this node no longer runs. {_CHOOSE_VIDEO}",
                           "fal removed Luma Ray 2", "another video node"),
    "luma-ray2-flash-modify": _note(
        "Luma Ray 2 Flash Modify",
        "fal removed Luma Ray 2 Flash Modify, so this node no longer runs. Runway Aleph can restyle a video.",
        "fal removed Luma Ray 2 Flash Modify", "Runway Aleph"),
    "pika-i2v": _note("Pika 2.2 Image-to-Video", f"fal removed Pika 2.2, so this node no longer runs. {_CHOOSE_VIDEO}",
                      "fal removed Pika 2.2", "another video node"),
    "hunyuan-video": _note("HunyuanVideo T2V", f"fal removed HunyuanVideo, so this node no longer runs. {_CHOOSE_VIDEO}",
                           "fal removed HunyuanVideo", "another video node"),
    "ltx-video-2": {
        "replacement": "ltx-2-3",
        "label": "LTX 2.3 (was LTX Video 2)",
        "displayName": "LTX Video 2",
        "params": _renamed(
            {"duration": "duration", "resolution": "resolution", "fps": "fps", "generate_audio": "generate_audio"},
            defaults={"duration": "6", "resolution": "1080p", "fps": "25", "generate_audio": True}),
        "reason": "fal removed LTX Video 2",
        "notice": "It now runs LTX 2.3.",
        "inputs": {"image": "image", "prompt": "prompt"},
        "outputs": {"video": "video"},
    },
    "gpt-image-1-5": {
        "replacement": "gpt-image-2-5-generate",
        "label": "GPT Image 2.5 (was GPT Image 1.5)",
        "displayName": "GPT Image 1.5",
        "params": _renamed(
            {"image_size": "size", "quality": "quality", "background": "background", "output_format": "output_format"},
            defaults={"image_size": "1024x1024", "quality": "high", "background": "auto", "output_format": "png"},
            add={"model": "gpt-image-2.5-flare"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 1.5", day="December 1, 2026"),
        "notice": "It now runs GPT Image 2.5 Flare with your OpenAI key, one image per run.",
        "inputs": {"prompt": "prompt", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    "gpt-image-1-5-edit": {
        "replacement": "gpt-image-2-5-edit",
        "label": "GPT Image 2.5 Edit (was GPT Image 1.5 Edit)",
        "displayName": "GPT Image 1.5 Edit",
        "params": _renamed(
            {"image_size": "size", "quality": "quality", "background": "background", "output_format": "output_format"},
            defaults={"image_size": "auto", "quality": "high", "background": "auto", "output_format": "png"},
            add={"model": "gpt-image-2.5-sunburst"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 1.5", day="December 1, 2026"),
        "notice": "It now runs GPT Image 2.5 Sunburst with your OpenAI key, one image per run.",
        "inputs": {"prompt": "prompt", "images": "images", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    "gpt-image-2-generate": {
        "on": GPT_IMAGE_2_SHUTDOWN,
        "replacement": "gpt-image-2-5-generate",
        "label": "GPT Image 2.5 (was GPT Image 2)",
        "displayName": "GPT Image 2",
        "params": _renamed(
            {"size": "size", "quality": "quality", "output_format": "output_format",
             "output_compression": "output_compression", "moderation": "moderation"},
            add={"model": "gpt-image-2.5-flare"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 2", day="February 10, 2027"),
        "notice": "It now runs GPT Image 2.5 Flare.",
        "inputs": {"prompt": "prompt", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    "gpt-image-2-edit": {
        "on": GPT_IMAGE_2_SHUTDOWN,
        "replacement": "gpt-image-2-5-edit",
        "label": "GPT Image 2.5 Edit (was GPT Image 2 Edit)",
        "displayName": "GPT Image 2 Edit",
        "params": _renamed(
            {"size": "size", "quality": "quality", "output_format": "output_format",
             "output_compression": "output_compression", "moderation": "moderation"},
            add={"model": "gpt-image-2.5-sunburst"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 2", day="February 10, 2027"),
        "notice": "It now runs GPT Image 2.5 Sunburst.",
        "inputs": {"images": "images", "prompt": "prompt", "mask": "mask", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    "gpt-image-2-fal-generate": {
        "on": GPT_IMAGE_2_SHUTDOWN,
        "replacement": "gpt-image-2-5-generate",
        "label": "GPT Image 2.5 (was GPT Image 2)",
        "displayName": "GPT Image 2 (FAL)",
        "params": _renamed(
            {"image_size": "size", "quality": "quality", "output_format": "output_format"},
            {"image_size": _FAL_GPT_IMAGE_2_SIZES},
            defaults={"image_size": "landscape_4_3", "quality": "high", "output_format": "png"},
            add={"model": "gpt-image-2.5-flare"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 2", day="February 10, 2027"),
        "notice": "It now runs GPT Image 2.5 Flare with your OpenAI key, one image per run.",
        "inputs": {"prompt": "prompt", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    "gpt-image-2-fal-edit": {
        "on": GPT_IMAGE_2_SHUTDOWN,
        "replacement": "gpt-image-2-5-edit",
        "label": "GPT Image 2.5 Edit (was GPT Image 2 Edit)",
        "displayName": "GPT Image 2 Edit (FAL)",
        "params": _renamed(
            {"image_size": "size", "quality": "quality", "output_format": "output_format"},
            {"image_size": _FAL_GPT_IMAGE_2_SIZES},
            defaults={"image_size": "auto", "quality": "high", "output_format": "png"},
            add={"model": "gpt-image-2.5-sunburst"}),
        "reason": _GPT_IMAGE_REASON.format(name="GPT Image 2", day="February 10, 2027"),
        "notice": "It now runs GPT Image 2.5 Sunburst with your OpenAI key, one image per run.",
        "inputs": {"images": "images", "prompt": "prompt", "moodboard": "moodboard"},
        "outputs": {"image": "image"},
    },
    **{node_id: _note(name, f"{reason}, so this node no longer runs. Use {use}.", reason, use)
       for node_id, (name, reason, use) in _KREA_REMOVED.items()},
}


def _retired_entry(definition_id: Any) -> dict[str, Any] | None:
    if not isinstance(definition_id, str):
        return None
    retired = RETIRED.get(definition_id)
    if retired is not None and isinstance(retired.get("on"), date) and _today() < retired["on"]:
        return None
    return retired


# Veo 2 offered 5 s, which 3.1 doesn't; 6 s is the nearest without cutting the clip short.
_VEO_MODELS = {
    "veo-3.0-generate-001": "veo-3.1-generate-001",
    "veo-3.0-fast-generate-001": "veo-3.1-fast-generate-001",
    "veo-2.0-generate-001": "veo-3.1-generate-001",
    "veo-3.1-generate-preview": "veo-3.1-generate-001",
    "veo-3.1-fast-generate-preview": "veo-3.1-fast-generate-001",
    "veo-3.1-lite-generate-preview": "veo-3.1-lite-generate-001",
}


def _veo_params(params: dict[str, Any]) -> dict[str, Any]:
    if params.get("model") not in _VEO_MODELS:
        return params
    migrated = {**params, "model": _VEO_MODELS[params["model"]]}
    if str(migrated.get("duration")) == "5":
        migrated["duration"] = "6"
    return migrated


# Veo 3.1 on Runway takes 4, 6 or 8 s; a saved duration rounds up to the
# nearest of those (never shorter than what was saved, capped at 8).
def _veo31_duration(value: Any) -> Any:
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return value
    return next((d for d in (4, 6, 8) if seconds <= d), 8)


def _runway_video_params(params: dict[str, Any]) -> dict[str, Any]:
    model = params.get("model")
    if model == "gen3a_turbo":
        return {**params, "model": "gen4_turbo"}
    if model == "veo3":
        # No saved duration means the node ran at the 5 s default, which Veo 3.1
        # doesn't take; round that up to 6 like an explicit 5.
        saved = params.get("duration")
        duration = 5 if saved is None or saved == "" else saved
        return {**params, "model": "veo3.1", "duration": _veo31_duration(duration)}
    return params


def _runway_aleph_params(params: dict[str, Any]) -> dict[str, Any]:
    if params.get("model") == "gen4_aleph":
        return {**params, "model": "aleph2"}
    return params


def _model_after(shutdown: date, models: dict[str, str]):
    """Move a saved ``model`` to its replacement once ``shutdown`` has passed."""
    def fix(params: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(params.get("model"), str) or params["model"] not in models or _today() < shutdown:
            return params
        return {**params, "model": models[params["model"]]}
    return fix


def _param_after(shutdown: date, key: str, values: dict[str, str]):
    """Move a saved enum value to its replacement once ``shutdown`` has passed."""
    def fix(params: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(params.get(key), str) or params[key] not in values or _today() < shutdown:
            return params
        return {**params, key: values[params[key]]}
    return fix


GPT_IMAGE_1_SHUTDOWN = date(2026, 10, 23)
GPT_IMAGE_15_SHUTDOWN = date(2026, 12, 1)
OPENAI_LEGACY_CHAT_SHUTDOWN = date(2027, 1, 14)
MESHY_6_SHUTDOWN = date(2027, 1, 28)
MESHY_LOWPOLY_SHUTDOWN = date(2026, 10, 30)
MESHY_SMART_TOPOLOGY_MAX_POLYCOUNT = 15000


def _meshy_params(params: dict[str, Any], *, geometry: bool = True) -> dict[str, Any]:
    migrated = dict(params)
    if migrated.get("ai_model") == "meshy-5":
        migrated["ai_model"] = "meshy-6-lite"
        # Its textures are 2K only (handlers/meshy.py), and the run would stop on this.
        if migrated.get("hd_texture"):
            migrated["hd_texture"] = False
    if geometry and migrated.get("ai_model") == "meshy-7":
        migrated["ai_model"] = "meshy-7.1"
    if migrated.get("ai_model") == "meshy-6" and _today() >= MESHY_6_SHUTDOWN:
        migrated["ai_model"] = "latest"
    if migrated.get("model_type") == "lowpoly" and _today() >= MESHY_LOWPOLY_SHUTDOWN:
        migrated["model_type"] = "smart-topology"
        if migrated.get("topology") == "quad":
            migrated["topology"] = "triangle"
        try:
            polycount = int(migrated.get("target_polycount"))
        except (TypeError, ValueError):
            polycount = None
        if polycount is None or polycount > MESHY_SMART_TOPOLOGY_MAX_POLYCOUNT:
            migrated["target_polycount"] = MESHY_SMART_TOPOLOGY_MAX_POLYCOUNT
    return migrated

GEMINI_TTS_PREVIEWS_SHUTDOWN = date(2027, 1, 30)
_GEMINI_TTS_MODELS = {
    "gemini-2.5-flash-preview-tts": "gemini-3.8-flash-tts",
    "gemini-2.5-pro-preview-tts": "gemini-3.8-flash-tts",
    "gemini-3.1-flash-tts-preview": "gemini-3.8-flash-lite-tts",
}


def _openai_image_params(params: dict[str, Any], replacement: str) -> dict[str, Any]:
    migrated = _model_after(GPT_IMAGE_1_SHUTDOWN, {"gpt-image-1": replacement})(params)
    return _model_after(GPT_IMAGE_15_SHUTDOWN, {
        "gpt-image-1.5": replacement, "gpt-image-1-mini": replacement,
    })(migrated)


def _openai_chat_params(params: dict[str, Any]) -> dict[str, Any]:
    """The GPT-4 models move to GPT-6 Luna with reasoning off: they never
    reasoned, so a moved node would otherwise start paying for thinking tokens.

    OpenAI's table names gpt-5.6-luna for gpt-4.1-nano, at $0.20 / $1.20 per 1M
    tokens against nano's $0.10 / $0.40. GPT-6 Luna is $0.10 / $0.50, the lowest
    of its current chat models (developers.openai.com model pages, read 2026-12-31)."""
    migrated = _model_now({"gpt-4.1-nano": "gpt-6-luna"})(params)
    migrated = _model_after(OPENAI_LEGACY_CHAT_SHUTDOWN, {
        "gpt-4o": "gpt-6-luna", "gpt-4o-mini": "gpt-6-luna",
        "gpt-4.1": "gpt-6-luna", "gpt-4.1-mini": "gpt-6-luna",
    })(migrated)
    return params if migrated is params else {**migrated, "reasoning_effort": "none"}


# What v0.2.0 read as off where it stored a setting (main._to_bool), except a blank,
# which its fal and BytePlus requests left out or sent as the default.
_OFF = ("false", "0", "no", "off")


def _seedance_1_params(params: dict[str, Any], wired: frozenset[str] = frozenset()) -> dict[str, Any]:
    """Seedance 1.5 Pro made sound unless "Generate audio" was switched off: with the
    setting unset, BytePlus was sent true and fal's own default is true. A silent
    node goes to 1.0 Pro Fast, which costs less than 1.5 did, and one with sound to
    1.0 Pro, which costs about the same (Justin, 2026-12-31). Neither makes sound.

    Fast takes a start image only, on both providers, so a node with an end image
    connected stays on 1.0 Pro. It takes every length, size, shape, seed and fixed
    camera this node offers (fal's schema; BytePlus's model catalog; read 2026-12-31)."""
    if str(params.get("model")) != "1.5":
        return params
    silent = str(params.get("generate_audio")).strip().lower() in _OFF
    return {**params, "model": "1.0-fast" if silent and "end_image" not in wired else "1.0"}


_QUIVER_MODELS = {"arrow-1": "arrow-2.5", "arrow-1.1": "arrow-2.5", "arrow-1.1-max": "arrow-2.5"}


def _quiver_params(params: dict[str, Any]) -> dict[str, Any]:
    """Arrow 1.x is off. Arrow 2, which the node's live model list could offer,
    shuts down on January 7, 2027; each replacement "keeps its predecessor's token
    rates" (docs.quiver.ai, Migrate to Arrow 2.5, read 2026-12-31)."""
    return _model_after(date(2027, 1, 7), {"arrow-2": "arrow-2.5", "arrow-2-telos": "arrow-2.5-telos"})(
        _model_now(_QUIVER_MODELS)(params))


_GEMINI_CHAT_MODELS = {
    "gemini-4-argon": "gemini-4-carbon",
    "gemini-2.5-pro": "gemini-3.8-flash",
    "gemini-2.5-flash": "gemini-3.5-flash-lite",
    "gemini-3.5-flash": "gemini-3.6-flash",
}


# The lowest and the middle Thinking Level of the models a Gemini 2.5 node moves
# to (handlers/google_gemini.py GEMINI_CHAT_THINKING_LEVELS; a test compares them).
_GEMINI_LOWEST_THINKING = {"gemini-3.8-flash": "low", "gemini-3.5-flash-lite": "minimal"}
_GEMINI_DEFAULT_THINKING = "medium"


def _no_thinking_budget(budget: Any) -> bool:
    try:
        return budget is None or float(str(budget).strip() or 0) == 0
    except ValueError:
        return False


def _gemini_chat_params(params: dict[str, Any]) -> dict[str, Any]:
    """Gemini 2.5 takes a thinking budget in tokens, where 0 is off. Its
    replacements take a level and can't turn thinking off, and thinking is billed
    as output. So a node with a budget of 0, or none, gets the lowest level,
    whatever Thinking Level it holds: that setting is hidden on a 2.5 model and was
    never sent to one, so a level there is left over from another model. A node with
    a budget keeps thinking, at its own level or the middle one."""
    migrated = _model_now(_GEMINI_CHAT_MODELS)(params)
    lowest = _GEMINI_LOWEST_THINKING.get(migrated["model"]) if migrated is not params else None
    if lowest is None:
        return migrated
    budget, level = migrated.pop("thinkingBudget", None), migrated.get("thinkingLevel")
    if _no_thinking_budget(budget) or level == "minimal":
        migrated["thinkingLevel"] = lowest
    elif level in (None, ""):
        migrated["thinkingLevel"] = _GEMINI_DEFAULT_THINKING
    return migrated


def _model_now(models: dict[str, str], key: str = "model"):
    """Move a saved value whose model is already off to its replacement."""
    def fix(params: dict[str, Any]) -> dict[str, Any]:
        value = params.get(key)
        return {**params, key: models[value]} if isinstance(value, str) and value in models else params
    return fix


def _asset_reference(public: str, internal: str, copies: tuple[str, ...]):
    """Move a saved internal asset id to the ``public`` param; drop the copies."""
    def fix(params: dict[str, Any]) -> dict[str, Any]:
        saved = params.pop(internal, None)
        current = params.get(public)
        if not (isinstance(current, str) and current.strip()) and isinstance(saved, str) and saved.strip():
            params[public] = saved.strip()
        for key in copies:
            params.pop(key, None)
        return params
    return fix


RETIRED_PARAMS: dict[str, Any] = {
    "veo-3": _veo_params,
    "gpt-image-1-generate": lambda params: _openai_image_params(params, "gpt-image-2.5-flare"),
    "gpt-image-1-edit": lambda params: _openai_image_params(params, "gpt-image-2.5-sunburst"),
    "gpt-4o-chat": _openai_chat_params,
    "seedance-v1-5": _seedance_1_params,
    "quiver-arrow-generate": _quiver_params,
    "quiver-arrow-vectorize": _quiver_params,
    "gemini-chat": _gemini_chat_params,
    # MiniMax's 2.3 Fast makes video from an image only, so this text node never ran on it.
    "minimax-t2v": _model_now({"MiniMax-Hailuo-2.3-Fast": "MiniMax-Hailuo-2.3"}),
    "gemini-embeddings": _model_now({"gemini-embedding-2-preview": "gemini-embedding-2"}),
    "elevenlabs-stt": _model_now({"scribe_v1": "scribe_v3"}, "model_id"),
    "elevenlabs-music": _param_after(date(2027, 1, 31), "model_id", {"music_v1": "music_v2_5"}),
    "elevenlabs-sfx": _param_after(date(2027, 3, 1), "model_id", {
        "eleven_text_to_sound_v2": "eleven_text_to_sound_v3",
    }),
    "meshy-text-to-3d": _meshy_params,
    "meshy-image-to-3d": _meshy_params,
    "meshy-multi-image-to-3d": _meshy_params,
    "meshy-retexture": lambda params: _meshy_params(params, geometry=False),
    # "gemini-2.5-flash-image | March 15, 2027 | gemini-3.1-flash-lite-image" (Google's
    # deprecations table, read 2026-12-31): $0.0336 an image against $0.039.
    "nano-banana": _model_after(date(2027, 3, 15), {"gemini-2.5-flash-image": "gemini-3.1-flash-lite-image"}),
    "gemini-tts": _model_after(GEMINI_TTS_PREVIEWS_SHUTDOWN, _GEMINI_TTS_MODELS),
    "runway-video": _runway_video_params,
    "runway-aleph": _runway_aleph_params,
    "nebula-moodboard": _asset_reference("moodboard", "_moodboardId", (
        "_moodboardName", "_moodboardThumbnail", "_moodboardImageCount", "_moodboardMode")),
    "character": _asset_reference("character", "_characterId", ("_characterName", "_characterThumbnail")),
}


# The fixes above that also depend on which of the node's inputs are connected.
_READS_CONNECTIONS = frozenset({"seedance-v1-5"})


def wired_ports(connections: Iterable[tuple[Any, Any]]) -> dict[str, frozenset[str]]:
    """{node: its connected input ports} from (target, target port) pairs."""
    ports: dict[str, set[str]] = {}
    for target, port in connections:
        ports.setdefault(str(target), set()).add(str(port))
    return {target: frozenset(held) for target, held in ports.items()}


def migrate_params(
    definition_id: str, params: dict[str, Any] | None, wired: Iterable[str] = (),
) -> dict[str, Any]:
    """``params`` with any retired option values replaced (``RETIRED_PARAMS``).
    ``wired`` names the node's connected input ports, where the caller knows them.

    Staging runs this through ``migrate_node``; run requests, node creation and
    param updates, and price estimates run it too, so a canvas opened before a
    shutdown date and run after it sends the replacement, not the dead value."""
    fix, held = RETIRED_PARAMS.get(definition_id), dict(params or {})
    if fix is None:
        return held
    return fix(held, frozenset(wired)) if definition_id in _READS_CONNECTIONS else fix(held)


def migrate_param_update(
    definition_id: str, before: dict[str, Any] | None, update: dict[str, Any], wired: Iterable[str] = (),
) -> dict[str, Any]:
    """A partial param update with retired values replaced.

    Migrates the merged params, so a fix that depends on other params (Meshy
    lowpoly clamps the polycount) sees the stored ones, and returns the
    updated keys plus any stored key the fix changed."""
    before = dict(before or {})
    merged = migrate_params(definition_id, {**before, **update}, wired)
    return {k: v for k, v in merged.items() if k in update or before.get(k, _MISSING) != v}


_MISSING = object()


def default_until(shutdown: date, old: str, new: str) -> str:
    """A handler's fallback model for a node with no stored ``model``: the old
    default until ``shutdown``, so the default doesn't change before the date."""
    return old if _today() < shutdown else new


# -- folded nodes (MERGED) ------------------------------------------------------

# node_route.PROVIDER_PARAM; spelled out so this module imports only move_costs.
PROVIDER_PARAM = "_provider"
MERGED_ROUTE = "krea"
# The old Krea handler's billing mode when a node saved none
# (handlers/krea_gateway.py: params.get("_kreaAuth", "api-token")).
_KREA_DEFAULT_AUTH = "api-token"

# Values typed on an old Krea node that the new node reads only from a port:
# param key -> (input node, its value param, its output port). The old Krea
# handler sent a wired port's value instead of the typed one, so a typed value
# under a wired port was never used and is dropped.
_TEXT_INPUT = ("text-input", "value", "text")
_IMAGE_INPUT = ("image-input", "filePath", "image")
_VIDEO_INPUT = ("video-input", "filePath", "video")


def _folded(kept: tuple[str, ...], value_maps: dict[str, dict[Any, Any]] | None = None):
    """Params for a folded Krea node: the kept keys (renamed values where
    ``value_maps`` says), set to the Krea route with the saved billing mode.
    A saved value outside the old options is kept as it is; the run then
    stops before billing (node_route.route_block), never a silent rewrite."""
    value_maps = value_maps or {}

    def migrate(params: dict[str, Any]) -> dict[str, Any]:
        migrated: dict[str, Any] = {}
        for key in kept:
            if key in params:
                value = params[key]
                mapping = value_maps.get(key, {})
                migrated[key] = mapping.get(value, value) if isinstance(value, (str, int, float)) else value
        # Frontend-internal keys (previews, notes, _kreaAuth) carry over.
        migrated.update({k: v for k, v in params.items() if k.startswith("_")})
        migrated[PROVIDER_PARAM] = MERGED_ROUTE
        migrated["_kreaAuth"] = params.get("_kreaAuth") or _KREA_DEFAULT_AUTH
        return migrated
    return migrate


_FOLD_REASON = "it is now one node with a provider switcher, set to Krea"

# Old id -> the node it folded into. ``inputs`` and ``outputs`` map the old
# port ids to the new ones (None: no counterpart). ``typed`` lists the old
# params whose value moves to an input node wired to that new port. Old ports
# and params from backend/data/node_definitions.json and the Krea catalog at
# ab436602 (pr3-spec/migration-map.json, 2026-10-15).
_KREA_JOB_OUTPUTS = {"video": "video", "videos": None, "artifacts": None, "job": None}
MERGED: dict[str, dict[str, Any]] = {
    "krea-video-black-forest-labs-flux-3-video": {
        "into": "flux-3-video",
        "displayName": "Flux 3 Video (Krea)",
        "params": _folded(("duration", "resolution", "aspect_ratio", "generate_audio"),
                          {"resolution": {"720p": "hd", "1080p": "fhd"}}),
        "inputs": {"prompt": "prompt", "start_image": "start_image", "start_video": "start_video",
                   "end_image": "end_image"},
        "outputs": _KREA_JOB_OUTPUTS,
        "typed": {"prompt": _TEXT_INPUT, "start_image": _IMAGE_INPUT, "start_video": _VIDEO_INPUT,
                  "end_image": _IMAGE_INPUT},
        "reason": _FOLD_REASON,
    },
    "krea-video-black-forest-labs-flux-video-edit": {
        "into": "flux-video-edit",
        "displayName": "Flux Video Edit (Krea)",
        "params": _folded(()),
        "inputs": {"prompt": "prompt", "start_video": "start_video"},
        "outputs": _KREA_JOB_OUTPUTS,
        "typed": {"prompt": _TEXT_INPUT, "start_video": _VIDEO_INPUT},
        "reason": _FOLD_REASON,
    },
    "krea-enhance-black-forest-labs-flux-video-upscale": {
        "into": "flux-video-upscale",
        "displayName": "Flux Video Upscale (Krea)",
        "params": _folded(("creativity", "upscale_factor"), {"creativity": {"precise": 0, "creative": 1}}),
        "inputs": {"prompt": "prompt", "video_url": "video"},
        "outputs": _KREA_JOB_OUTPUTS,
        "typed": {"prompt": _TEXT_INPUT, "video_url": _VIDEO_INPUT},
        "reason": _FOLD_REASON,
    },
}


def retired_display_name(definition_id: Any) -> str:
    """The name a retired node had in the catalog, for a saved node of that
    type; "" when the id was never retired."""
    entry = folded_entry(definition_id) or _retired_entry(definition_id)
    return entry["displayName"] if entry else ""


def folded_entry(definition_id: Any) -> dict[str, Any] | None:
    """The ``MERGED`` entry for a folded definition id, else None. Saved
    graphs arrive unvalidated, so anything that isn't a string is no id."""
    return MERGED.get(definition_id) if isinstance(definition_id, str) else None


def merged_into(definition_id: str) -> str:
    """The node a folded definition became, or the id itself."""
    merged = folded_entry(definition_id)
    return merged["into"] if merged else definition_id


def migrate_node(
    definition_id: str, params: dict[str, Any] | None, label: str | None = None,
) -> tuple[str, dict[str, Any], str | None]:
    """(definitionId, params, label) for a node, replaced if its definition is
    retired or folded into another.

    A node the person renamed keeps its own title. Any other retired node
    takes the retirement title, so the canvas says what changed; a folded one
    takes the new node's own name (it is the same model, on the same
    provider). Values typed into a folded node's ports are dropped here;
    ``migrate_graph`` moves them to input nodes first."""
    merged = folded_entry(definition_id)
    if merged is not None:
        custom = label if isinstance(label, str) and label.strip() and label.strip() != merged["displayName"] else None
        return merged["into"], merged["params"](dict(params or {})), custom
    retired = _retired_entry(definition_id)
    if retired is None:
        return definition_id, migrate_params(definition_id, params), label
    custom = label if isinstance(label, str) and label.strip() and label.strip() != retired["displayName"] else None
    moved = retired["params"](dict(params or {}))
    return retired["replacement"], moved, custom or _retired_label(retired, moved)


def _retired_label(retired: dict[str, Any], moved: dict[str, Any]) -> str:
    """The title a replaced node takes. Sora 2 Pro lands on Veo 3.1, not Fast."""
    if moved.get("model") == "veo-3.1-generate-001":
        return retired["label"].replace("Veo 3.1 Fast", "Veo 3.1")
    return retired["label"]


# Names for the values a param fix moves, for the line the person reads when a
# saved project opens. A pair missing here is not announced: a renamed id for
# the same model (the Veo previews) changes nothing they'd notice.
_MODEL_NAMES = {
    "gpt-image-1": "GPT Image 1", "gpt-image-1.5": "GPT Image 1.5", "gpt-image-1-mini": "GPT Image 1 Mini",
    "gpt-image-2.5-flare": "GPT Image 2.5 Flare", "gpt-image-2.5-sunburst": "GPT Image 2.5 Sunburst",
    "gpt-4.1-nano": "GPT-4.1 nano", "gpt-6-luna": "GPT-6 Luna",
    "gpt-4o": "GPT-4o", "gpt-4o-mini": "GPT-4o Mini", "gpt-4.1": "GPT-4.1", "gpt-4.1-mini": "GPT-4.1 Mini",
    "arrow-1": "Arrow 1", "arrow-1.1": "Arrow 1.1", "arrow-1.1-max": "Arrow 1.1 Max", "arrow-2.5": "Arrow 2.5",
    "arrow-2": "Arrow 2", "arrow-2-telos": "Arrow 2 Telos", "arrow-2.5-telos": "Arrow 2.5 Telos",
    "gemini-4-argon": "Gemini 4 Argon", "gemini-4-carbon": "Gemini 4 Carbon",
    "gemini-2.5-pro": "Gemini 2.5 Pro", "gemini-3.8-flash": "Gemini 3.8 Flash",
    "gemini-2.5-flash": "Gemini 2.5 Flash", "gemini-3.5-flash-lite": "Gemini 3.5 Flash-Lite",
    "gemini-3.5-flash": "Gemini 3.5 Flash", "gemini-3.6-flash": "Gemini 3.6 Flash",
    "gemini-embedding-2-preview": "Embedding 2 preview", "gemini-embedding-2": "Embedding 2",
    "gemini-2.5-flash-preview-tts": "Gemini 2.5 Flash TTS", "gemini-2.5-pro-preview-tts": "Gemini 2.5 Pro TTS",
    "gemini-3.1-flash-tts-preview": "Gemini 3.1 Flash TTS", "gemini-3.8-flash-tts": "Gemini 3.8 Flash TTS",
    "gemini-3.8-flash-lite-tts": "Gemini 3.8 Flash-Lite TTS",
    "scribe_v1": "Scribe v1", "scribe_v3": "Scribe v3", "music_v1": "Music v1", "music_v2_5": "Music v2.5",
    "eleven_text_to_sound_v2": "Sound effects v2", "eleven_text_to_sound_v3": "Sound effects v3",
    "meshy-5": "Meshy 5", "meshy-6": "Meshy 6", "meshy-7": "Meshy 7", "meshy-7.1": "Meshy 7.1",
    "latest": "Meshy’s latest model",
    "gemini-2.5-flash-image": "Nano Banana (2.5 Flash)", "gemini-3.1-flash-lite-image": "Nano Banana 2 Lite",
    "meshy-6-lite": "Meshy 6 Lite", "lowpoly": "Low Poly", "smart-topology": "Smart Topology",
    "1.5": "Seedance 1.5 Pro", "1.0": "Seedance 1.0 Pro", "1.0-fast": "Seedance 1.0 Pro Fast",
    "veo-3.0-generate-001": "Veo 3", "veo-3.0-fast-generate-001": "Veo 3 Fast", "veo-2.0-generate-001": "Veo 2",
    "veo-3.1-generate-001": "Veo 3.1", "veo-3.1-fast-generate-001": "Veo 3.1 Fast",
    "gen3a_turbo": "Gen-3 Alpha Turbo", "gen4_turbo": "Gen-4 Turbo", "veo3": "Veo 3", "veo3.1": "Veo 3.1",
    "gen4_aleph": "Gen-4 Aleph", "aleph2": "Aleph 2.0",
    "MiniMax-Hailuo-2.3-Fast": "Hailuo 2.3 Fast", "MiniMax-Hailuo-2.3": "Hailuo 2.3",
}
_MODEL_KEYS = ("model", "model_id", "ai_model", "model_type")

# Why a node moved, where its old model is still on sale but can't run on it.
_MOVE_REASONS = {
    ("minimax-t2v", "MiniMax-Hailuo-2.3-Fast"): "Hailuo 2.3 Fast only makes video from an image",
}


def _seedance_detail(before: dict[str, Any], after: dict[str, Any]) -> str | None:
    """What else changes on a moved Seedance 1.5 Pro node (``_seedance_1_params``).
    Its cost is never said here: services/move_costs.py works it out."""
    if str(before.get("model")) != "1.5" or after.get("model") != "1.0":
        return None
    if _seedance_1_params(before)["model"] == "1.0":
        return "Seedance 1.0 Pro makes video without sound. For sound, pick Seedance 2.0 Mini in “Model”."
    return ("Seedance 1.0 Pro Fast costs less but can’t use an end image. To switch to it, disconnect the end image "
            "and pick it in “Model”.")


def _thinking_detail(before: dict[str, Any], after: dict[str, Any]) -> str | None:
    """What a moved Gemini 2.5 node's thinking became (``_gemini_chat_params``)."""
    model, level = after.get("model"), after.get("thinkingLevel")
    if before.get("model") not in ("gemini-2.5-pro", "gemini-2.5-flash") or model not in _MODEL_NAMES:
        return None
    if level == _GEMINI_LOWEST_THINKING.get(model):
        return (f"{_MODEL_NAMES[model]} can’t turn thinking off, so “Thinking Level” is on {str(level).title()}, "
                "its lowest. Thinking is billed as output.")
    if "thinkingBudget" in before and "thinkingBudget" not in after and before["thinkingBudget"] not in (None, ""):
        return f"Its thinking budget became “Thinking Level”: {str(level).title()}."
    return None


def _param_notice(definition_id: Any, params: Any, wired: Iterable[str] = ()) -> str | None:
    """"now uses …" for a node whose saved model ``migrate_params`` replaces,
    else None. ``params`` is unvalidated saved data."""
    if not isinstance(definition_id, str) or definition_id not in RETIRED_PARAMS or not isinstance(params, dict):
        return None
    migrated = migrate_params(definition_id, params, wired)
    for key in _MODEL_KEYS:
        before, after = params.get(key), migrated.get(key)
        if isinstance(before, float):
            before = str(before)  # Seedance's "1.5", as an agent can save it
        if not isinstance(before, str) or before == after or before not in _MODEL_NAMES or after not in _MODEL_NAMES:
            continue
        return " ".join(filter(None, (
            f"now uses {_MODEL_NAMES[after]}, because "
            + _MOVE_REASONS.get((definition_id, before), f"{_MODEL_NAMES[before]} is no longer available") + ".",
            "Its textures are now 2K." if params.get("hd_texture") and migrated.get("hd_texture") is False else None,
            cost_sentence(definition_id, before, params, migrated),
            _seedance_detail(params, migrated) if definition_id == "seedance-v1-5" else None,
            _thinking_detail(params, migrated),
        )))
    return None


def _retired_notice(definition_id: str, retired: dict[str, Any], params: Any) -> str:
    """What happened to a node retired whole, and what it costs now."""
    if retired["replacement"] == "sticky-note":
        return (f"{retired['reason']}. This node is now a note that lists what it held, "
                "and its connections were removed.")
    before = params if isinstance(params, dict) else {}
    moved = retired["params"](dict(before))
    cost = cost_sentence(definition_id, None, before, moved)
    return " ".join(filter(None, (
        f"{retired['reason']}.", retired.get("notice") or f"It is now {_retired_label(retired, moved)}.", cost)))


def _notice_lines(notices: list[tuple[str, str]]) -> list[str]:
    """One line per change, naming every node it happened to: (name, what
    happened) pairs in canvas order."""
    grouped: dict[str, list[str]] = {}
    for name, what in notices:
        grouped.setdefault(what, []).append(f"“{name}”")
    lines = []
    for what, names in grouped.items():
        shown = names if len(names) <= 3 else [*names[:3], f"{len(names) - 3} more"]
        if len(names) > 1:
            what = what.replace("This node is now a note", "Each is now a note")
        who = shown[0] if len(shown) == 1 else f"{', '.join(shown[:-1])} and {shown[-1]}"
        lines.append(f"{who}: {what}" if not what.startswith("now ") or len(names) == 1 else f"{who}: each {what}")
    return lines


# How many saved files and links a retired node's note lists before it counts the rest.
_NOTE_RESULTS = 200


def _saved_output(outputs: Any) -> tuple[list[str], list[str]]:
    """What a retired node had made, for its note: (files and links, texts). A
    string that is a web address or a file path is a result; any other string in
    a port's ``value`` is text it wrote."""
    results: list[str] = []
    texts: list[str] = []

    def walk(value: Any, depth: int = 0) -> None:
        if depth > 12:
            return
        if isinstance(value, str):
            text = value.strip()
            if text.startswith(("http://", "https://", "/")) and "\n" not in text and " " not in text[:8]:
                if text not in results:
                    results.append(text)
            elif text and depth <= 2 and not text.startswith("data:") and text not in texts:
                texts.append(text)
        elif isinstance(value, dict):
            for item in value.values():
                walk(item, depth + 1)
        elif isinstance(value, list):
            for item in value:
                walk(item, depth + 1)

    for port in outputs.values() if isinstance(outputs, dict) else []:
        walk(port.get("value") if isinstance(port, dict) and "value" in port else port)
    return results, texts


def _connections(ref: str, edges: list[Any], names: dict[str, str]) -> list[str]:
    """Each connection a node had, as its own port and the other node's name and
    port, inputs first."""
    into, out = [], []
    for edge in edges:
        if not isinstance(edge, dict):
            continue
        source, target = str(edge.get("source")), str(edge.get("target"))
        source_port, target_port = (_key_name(str(edge.get(handle) or "")) for handle in ("sourceHandle", "targetHandle"))
        if target == ref:
            into.append(f"{target_port or 'Input'}: from “{names.get(source, source)}” ({source_port or 'Output'})")
        if source == ref:
            out.append(f"{source_port or 'Output'}: to “{names.get(target, target)}” ({target_port or 'Input'})")
    return into + out


def _kept_in_note(content: str, node: dict[str, Any], ref: str, edges: list[Any], names: dict[str, str]) -> str:
    """A retired node's note with what the node made and was connected to added.
    The canvas shows neither once it is a note."""
    world_id = _saved_world_id(node.get("outputs"))
    if world_id and world_id not in content:
        content += f"\n\nWorld ID: {world_id}"
    if connections := _connections(ref, edges, names):
        content += "\n\nIt was connected to:\n" + "\n".join(connections)
    results, texts = _saved_output(node.get("outputs"))
    if texts := [text for text in texts if text != world_id]:  # the note names the world's id
        content += NOTE_TEXTS + "\n\n".join(texts)
    if results:
        content += NOTE_RESULTS + "\n".join(results[:_NOTE_RESULTS])
        if len(results) > _NOTE_RESULTS:
            content += f"\nand {len(results) - _NOTE_RESULTS} more, which are not listed here"
    return content


def _saved_world_id(outputs: Any) -> str | None:
    """The World Labs id in a retired node's saved World output, if it has one."""
    world = outputs.get("world") if isinstance(outputs, dict) else None
    value = world.get("value") if isinstance(world, dict) else None
    world_id = value.get("worldId") if isinstance(value, dict) else None
    return world_id.strip() if isinstance(world_id, str) and world_id.strip() else None


def retired_to_note(definition_id: Any) -> bool:
    """Whether a retired definition has no replacement, so a saved one becomes a note."""
    retired = _retired_entry(definition_id)
    return retired is not None and retired["replacement"] == "sticky-note"


def needs_graph_migration(nodes: Iterable[Any]) -> bool:
    """Whether ``migrate_graph`` would change these nodes' definitions or has
    something to say about their settings. ``nodes`` are flat
    ({definitionId, params}); anything else in the list is ignored."""
    return any(
        folded_entry(node.get("definitionId")) or _retired_entry(node.get("definitionId"))
        or _param_notice(node.get("definitionId"), node.get("params"))
        for node in nodes if isinstance(node, dict)
    )


_OUTPUT_LABELS = {"videos": "All videos", "artifacts": "All artifacts", "job": "Job"}


def needs_input_context(nodes: Iterable[Any]) -> bool:
    """Read the project at boot only when a live node's move depends on a wire."""
    return any(
        isinstance(node, dict) and isinstance(kind := node.get("definitionId"), str)
        and kind in _READS_CONNECTIONS and _param_notice(kind, node.get("params"))
        for node in nodes
    )


def surviving_inputs(sources: dict[str, Any], edges: Iterable[Any]) -> Iterable[tuple[Any, Any]]:
    """The wires still supplying an input after retirement and folding.

    Keep the original edges for notes and warnings. An external source may
    legitimately be absent from an imported group of nodes.
    """
    for edge in edges:
        if not isinstance(edge, dict):
            continue
        kind = sources.get(str(edge.get("source")))
        if retired_to_note(kind) or kind == "sticky-note":
            continue
        folded, port = folded_entry(kind), edge.get("sourceHandle")
        if folded and isinstance(port, str) and folded["outputs"].get(port, port) is None:
            continue
        yield edge.get("target"), edge.get("targetHandle")


def _migrate_retired_graph(
    nodes: list[dict[str, Any]], edges: list[dict[str, Any]], key: str, snapshot_inputs: Iterable[tuple[Any, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """``migrate_graph``'s retired nodes (``RETIRED``): each becomes its
    replacement with its connections on the new port ids. One with no
    replacement becomes a sticky note that lists what it held (``_kept_in_note``);
    a note has no ports, so its connections go. Every retired node and
    every node on a retired model gets a line. A node whose connections change its
    replacement model gets that model here, because ``migrate_node``, which staging
    runs next, doesn't see them."""
    sources = {str(node.get(key)): node.get("definitionId") for node in nodes if isinstance(node, dict)}
    ports = wired_ports(chain(surviving_inputs(sources, edges), snapshot_inputs))
    moved: dict[int, dict[str, Any]] = {}
    retiring: dict[str, dict[str, Any]] = {}
    names: dict[str, str] = {}
    notices: list[tuple[str, str]] = []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        ref, label = str(node.get(key)), node.get("label")
        retired = _retired_entry(node.get("definitionId"))
        name = label.strip() if isinstance(label, str) and label.strip() else (
            (retired or {}).get("displayName") or _key_name(str(node.get("definitionId") or "")) or ref)
        names[ref] = name
        if retired is not None:
            retiring[ref] = retired
            notices.append((name, _retired_notice(node["definitionId"], retired, node.get("params"))))
        elif what := _param_notice(node.get("definitionId"), node.get("params"), ports.get(ref, ())):
            notices.append((name, what))
            params = migrate_params(node["definitionId"], node["params"], ports.get(ref, ()))
            if params != migrate_params(node["definitionId"], node["params"]):
                moved[id(node)] = {**node, "params": params}
    if moved:
        nodes = [moved.get(id(node), node) for node in nodes]
    if not retiring:
        return nodes, edges, _notice_lines(notices)

    out_edges: list[dict[str, Any]] = []
    for edge in edges:
        if not isinstance(edge, dict):
            out_edges.append(edge)
            continue
        edge = dict(edge)
        keep = True
        for end, handle, side in (("source", "sourceHandle", "outputs"), ("target", "targetHandle", "inputs")):
            retired = retiring.get(str(edge.get(end)))
            if retired is None:
                continue
            if retired["replacement"] == "sticky-note":
                keep = False
            elif isinstance(edge.get(handle), str) and side in retired:
                edge[handle] = retired[side].get(edge[handle], edge[handle])
        if keep:
            out_edges.append(edge)

    out_nodes: list[dict[str, Any]] = []
    for node in nodes:
        retired = retiring.get(str(node.get(key))) if isinstance(node, dict) else None
        if retired is None:
            out_nodes.append(node)
            continue
        params = node.get("params") if isinstance(node.get("params"), dict) else {}
        definition_id, params, label = migrate_node(str(node["definitionId"]), params, node.get("label"))
        migrated = {**node, "definitionId": definition_id, "params": params, "label": label}
        if retired["replacement"] == "sticky-note":
            params["content"] = _kept_in_note(params["content"], node, str(node.get(key)), edges, names)
            if "outputs" in node:
                migrated["outputs"] = {}
        elif isinstance(node.get("outputs"), dict) and "outputs" in retired:
            migrated["outputs"] = {
                retired["outputs"].get(handle, handle): value for handle, value in node["outputs"].items()
                if isinstance(handle, str)
            }
        out_nodes.append(migrated)
    return out_nodes, out_edges, _notice_lines(notices)


def migrate_graph(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    *,
    key: str = "id",
    new_id: Callable[[str], str] | None = None,
    snapshot_inputs: Iterable[tuple[Any, Any]] = (),
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """A saved graph with retired and folded nodes moved onto their replacements:
    (nodes, edges, warnings). Other nodes are left for ``migrate_node``; one it
    moves to another model has its line in the warnings already.
    Retired nodes: ``_migrate_retired_graph``. At startup ``snapshot_inputs``
    adds the project's browser-only connections to the model decision without
    putting nodes or half-wires into the live graph.

    ``nodes`` carry ``key`` (their reference), ``definitionId``, ``params``
    and optionally ``label``, ``position`` and ``outputs``; ``edges`` carry
    source/sourceHandle/target/targetHandle by reference. Other fields pass
    through. On a folded node:

    - the node becomes its new definition (``migrate_node``) and its saved
      outputs keep only the ports the new node has;
    - connections into it and out of it use the new port ids; one from a
      Krea job output with no counterpart is dropped, with a warning;
    - a prompt or media value typed on it, with nothing wired to that port,
      becomes a Text, Image or Video Input node wired to it (the new nodes
      read these only from ports). ``new_id(hint)`` names the added node;
      by default ``<ref>-<port>``. It goes 360 px to the left of the node,
      moved down past any positioned node it would cover (``_free_spot``).

    Added nodes have no ``label``; added edges have no ``id``.

    The graph is unvalidated (an import, a project file, the boot state), so
    nothing here may raise on its shape: an item that isn't a dict, or a
    handle that isn't a string, passes through untouched for staging to
    refuse as it did before the fold."""
    nodes, edges, warnings = _migrate_retired_graph(nodes, edges, key, snapshot_inputs)
    if not any(isinstance(node, dict) and folded_entry(node.get("definitionId")) for node in nodes):
        return nodes, edges, warnings
    taken = {str(node.get(key)) for node in nodes if isinstance(node, dict)}

    def fresh(hint: str) -> str:
        if new_id is not None:
            return new_id(hint)
        candidate, n = hint, 2
        while candidate in taken:
            candidate, n = f"{hint}-{n}", n + 1
        taken.add(candidate)
        return candidate

    folded: dict[str, dict[str, Any]] = {}
    names: dict[str, str] = {}
    for node in nodes:
        if not isinstance(node, dict):
            continue
        ref = str(node.get(key))
        names[ref] = node.get("label") if isinstance(node.get("label"), str) and node["label"].strip() else ref
        merged = folded_entry(node.get("definitionId"))
        if merged is not None:
            folded[ref] = merged
            if not (isinstance(node.get("label"), str) and node["label"].strip()):
                names[ref] = merged["displayName"]

    out_edges: list[dict[str, Any]] = []
    wired: set[tuple[str, str]] = set()
    for edge in edges:
        if not isinstance(edge, dict):
            out_edges.append(edge)
            continue
        edge = dict(edge)
        source, target = str(edge.get("source")), str(edge.get("target"))
        source_handle, target_handle = edge.get("sourceHandle"), edge.get("targetHandle")
        if source in folded and isinstance(source_handle, str) and source_handle in folded[source]["outputs"]:
            handle = folded[source]["outputs"][source_handle]
            if handle is None:
                warnings.append(
                    f"'{names[source]}' no longer has its Krea '{_OUTPUT_LABELS.get(edge['sourceHandle'], edge['sourceHandle'])}' "
                    f"output, so its connection to '{names.get(target, target)}' was removed.")
                continue
            edge["sourceHandle"] = handle
        if target in folded and isinstance(target_handle, str) and target_handle in folded[target]["inputs"]:
            edge["targetHandle"] = folded[target]["inputs"][target_handle]
        if target in folded:
            wired.add((target, str(edge.get("targetHandle"))))
        out_edges.append(edge)

    occupied = [spot for spot in (_spot(node) for node in nodes if isinstance(node, dict)) if spot is not None]
    out_nodes: list[dict[str, Any]] = []
    for node in nodes:
        merged = folded.get(str(node.get(key))) if isinstance(node, dict) else None
        if merged is None:
            out_nodes.append(node)
            continue
        ref = str(node.get(key))
        params = node.get("params") if isinstance(node.get("params"), dict) else {}
        definition_id, new_params, label = migrate_node(str(node["definitionId"]), params, node.get("label"))
        migrated = {**node, "definitionId": definition_id, "params": new_params}
        if label is None:
            migrated.pop("label", None)
        else:
            migrated["label"] = label
        if isinstance(node.get("outputs"), dict):
            migrated["outputs"] = {
                merged["outputs"][handle]: value for handle, value in node["outputs"].items()
                if isinstance(handle, str) and merged["outputs"].get(handle)
            }
        out_nodes.append(migrated)
        position = _spot(node)
        for param, (input_id, value_key, output_port) in merged["typed"].items():
            value = params.get(param)
            port = merged["inputs"][param]
            if not isinstance(value, str) or not value.strip() or (ref, port) in wired:
                continue
            added: dict[str, Any] = {key: fresh(f"{ref}-{port}"), "definitionId": input_id, "params": {value_key: value}}
            if position is not None:
                spot = _free_spot(position[0] - 360.0, position[1], occupied)
                occupied.append(spot)
                added["position"] = {"x": spot[0], "y": spot[1]}
            out_nodes.append(added)
            out_edges.append({"source": added[key], "sourceHandle": output_port, "target": ref, "targetHandle": port})
            wired.add((ref, port))
    return out_nodes, out_edges, warnings


# The room an added input node keeps clear around a saved node: wider than a
# card (route-table cards reach 300 px) and taller than a video card with its
# preview (about 380 px with five ports) or a text input (about 240 px).
_NODE_W, _NODE_H, _STEP = 320.0, 400.0, 40.0


def _spot(node: dict[str, Any]) -> tuple[float, float] | None:
    position = node.get("position")
    if not isinstance(position, dict):
        return None
    try:
        x, y = float(position["x"]), float(position["y"])
    except (KeyError, TypeError, ValueError, OverflowError):
        return None
    return (x, y) if math.isfinite(x) and math.isfinite(y) else None


def _free_spot(x: float, y: float, occupied: list[tuple[float, float]]) -> tuple[float, float]:
    """(x, y), or the first spot below it, in ``_STEP`` steps, that covers no
    positioned node. One pass over the nodes in its column, top to bottom: a
    step loop never ends where ``y + _STEP == y`` (a saved y of 1e18)."""
    start = y
    for oy in sorted(oy for ox, oy in occupied if abs(x - ox) < _NODE_W):
        if abs(y - oy) < _NODE_H:
            y = start + math.ceil((oy + _NODE_H - start) / _STEP) * _STEP
    return x, y


def retired_run_line(definition_id: str) -> str | None:
    """What a person reads when they start an old run again and it used a node
    that is gone. The run's record is never rewritten, so it can't run."""
    entry = folded_entry(definition_id) or _retired_entry(definition_id)
    if entry is None:
        return None
    name = entry["displayName"].split(" (sunsets")[0]
    line = f"This run used {name}, which is no longer available, so it can’t be run again."
    if retired_to_note(definition_id):
        return f"{line} Use {entry['use']} instead."
    return f"{line} Run the node on the canvas instead."


def retired_message(definition_id: str) -> str | None:
    """Why a definition is gone and what to use instead, for error messages."""
    merged = folded_entry(definition_id)
    if merged is not None:
        return f"{definition_id} is now part of {merged['into']} (provider: Krea). Use {merged['into']} instead."
    retired = _retired_entry(definition_id)
    if retired is None:
        return None
    message = f"{definition_id} was retired ({retired['reason']}). Use {retired.get('use') or retired['replacement']} instead"
    alternatives = retired.get("alternatives")
    if alternatives:
        message += " (or " + " or ".join(alternatives) + ")"
    return message + "."

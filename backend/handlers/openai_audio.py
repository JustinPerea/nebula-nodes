from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx

from models.graph import GraphNode, PortValueDict
from services.file_access import require_allowed_path
from execution.missing_credential import MissingCredentialError
from execution.person_line import missing_file_line, with_api_status, with_person_line

OPENAI_AUDIO_BASE = "https://api.openai.com/v1/audio"


async def handle_openai_stt(
    node: GraphNode,
    inputs: dict[str, PortValueDict],
    api_keys: dict[str, str],
) -> dict[str, Any]:
    audio_input = inputs.get("audio")
    if not audio_input or not audio_input.value:
        raise with_person_line(ValueError("Audio input is required for transcription"), "Connect audio to this node, then run it again.")

    api_key = api_keys.get("OPENAI_API_KEY")
    if not api_key:
        raise MissingCredentialError("OPENAI_API_KEY is required")

    audio_path = Path(str(audio_input.value))
    if not audio_path.exists():
        raise with_person_line(ValueError(f"Audio file not found: {audio_path}"), missing_file_line("audio file"))

    model = node.params.get("model", "whisper-1")
    response_format = node.params.get("response_format", "text")

    files = {"file": (audio_path.name, require_allowed_path(audio_path).read_bytes(), "audio/mpeg")}
    data: dict[str, str] = {"model": model}

    if response_format:
        data["response_format"] = response_format

    language = node.params.get("language")
    if language and language != "auto":
        data["language"] = language

    prompt = node.params.get("prompt")
    if prompt:
        data["prompt"] = str(prompt)

    # temperature is respected by whisper-1; gpt-4o-* models silently ignore it.
    # Skip forwarding the registry default (0) — only forward explicit non-zero values.
    temperature = node.params.get("temperature")
    if temperature is not None and temperature != "" and float(temperature) != 0:
        data["temperature"] = str(float(temperature))

    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{OPENAI_AUDIO_BASE}/transcriptions",
            headers={"Authorization": f"Bearer {api_key}"},
            files=files,
            data=data,
        )
        if response.status_code != 200:
            raise with_api_status(
                RuntimeError(f"OpenAI STT error {response.status_code}: {response.text}"), response.status_code)

    # Response structure depends on format
    if response_format in ("json", "verbose_json"):
        result_data = response.json()
        text = result_data.get("text", "")
    else:
        text = response.text

    return {"text": {"type": "Text", "value": text}}


async def handle_openai_translate(
    node: GraphNode,
    inputs: dict[str, PortValueDict],
    api_keys: dict[str, str],
) -> dict[str, Any]:
    audio_input = inputs.get("audio")
    if not audio_input or not audio_input.value:
        raise with_person_line(ValueError("Audio input is required for translation"), "Connect audio to this node, then run it again.")

    api_key = api_keys.get("OPENAI_API_KEY")
    if not api_key:
        raise MissingCredentialError("OPENAI_API_KEY is required")

    audio_path = Path(str(audio_input.value))
    if not audio_path.exists():
        raise with_person_line(ValueError(f"Audio file not found: {audio_path}"), missing_file_line("audio file"))

    files = {"file": (audio_path.name, require_allowed_path(audio_path).read_bytes(), "audio/mpeg")}
    # Only whisper-1 supports the translation endpoint; model is fixed.
    data: dict[str, str] = {"model": "whisper-1"}

    response_format = node.params.get("response_format", "text")
    if response_format:
        data["response_format"] = response_format

    prompt = node.params.get("prompt")
    if prompt:
        data["prompt"] = str(prompt)

    # Skip forwarding the registry default (0) — only forward explicit non-zero values.
    temperature = node.params.get("temperature")
    if temperature is not None and temperature != "" and float(temperature) != 0:
        data["temperature"] = str(float(temperature))

    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{OPENAI_AUDIO_BASE}/translations",
            headers={"Authorization": f"Bearer {api_key}"},
            files=files,
            data=data,
        )
        if response.status_code != 200:
            raise with_api_status(
                RuntimeError(f"OpenAI Translate error {response.status_code}: {response.text}"), response.status_code)

    if response_format in ("json", "verbose_json"):
        result_data = response.json()
        text = result_data.get("text", "")
    else:
        text = response.text

    return {"text": {"type": "Text", "value": text}}

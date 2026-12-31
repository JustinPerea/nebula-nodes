---
title: Contract exemplar — OpenAI Audio (STT / Translate)
kind: contract-exemplar
contract_version: 1
handler_family: openai
handler_pattern: sync
nodes:
  - openai-stt
  - openai-translate
verified: 2026-07-01
pricing_verified: 2026-07-01
stale_after_days: 30
sources:
  - https://developers.openai.com/api/docs/guides/speech-to-text
  - https://developers.openai.com/api/reference/resources/audio
  - https://developers.openai.com/api/docs/pricing
oracle:
  handler: backend/handlers/openai_audio.py
  tests: backend/tests/test_openai_audio_handler.py
  registry: backend/data/node_definitions.json
---

# Contract exemplar: OpenAI Audio (STT / Translate)

Template for porting agents. Two **sync** nodes sharing one handler module.

**In scope:** `openai-stt`, `openai-translate` (`OPENAI_API_KEY`).

**Out of scope:** ElevenLabs, Gemini TTS, and other audio providers.

---

## References & pricing

Re-check official links when `pricing_verified` is older than `stale_after_days`.

### Official references

| Resource | URL |
|----------|-----|
| Speech-to-text guide | https://developers.openai.com/api/docs/guides/speech-to-text |
| Audio API reference | https://developers.openai.com/api/reference/resources/audio |
| API pricing | https://developers.openai.com/api/docs/pricing |

### Nebula references

| Resource | Path |
|----------|------|
| Handler oracle | `backend/handlers/openai_audio.py` |
| OpenAI family rules | [../03-handler-families/openai.md](../03-handler-families/openai.md) |

### Pricing (indicative)

| Node | Billing unit | Notes |
|------|--------------|-------|
| `openai-stt` | Per minute | Model-dependent (`whisper-1`, `gpt-4o-transcribe`, …) |
| `openai-translate` | Per minute | Fixed `whisper-1` upstream |

Confirm current rates on [OpenAI pricing](https://developers.openai.com/api/docs/pricing) before production estimates.

---

## 1. How to use this file

| Step | Action |
|------|--------|
| 1 | Read [00-meta.md](../00-meta.md) |
| 2 | Implement **Vol 1** for both node ids (§2) |
| 3 | Implement **Vol 2 sync** transports (§3–§4) |
| 4 | Match pytest oracle in §8 |

**Oracle:** `openai_audio.py` + `test_openai_audio_handler.py`.

---

## 2. Node contract (Vol 1)

### `openai-stt`

| Field | Value |
|-------|-------|
| `id` | `openai-stt` |
| `displayName` | OpenAI Whisper STT |
| `apiEndpoint` | `/v1/audio/transcriptions` |
| *(same provider, key, pattern)* | |

**Input ports:** `audio` (Audio, required)

**Output ports:** `text` (Text)

**Params**

| `key` | `type` | `default` | Notes |
|-------|--------|-----------|-------|
| `model` | enum | `whisper-1` | `whisper-1`, `gpt-4o-transcribe`, `gpt-4o-mini-transcribe` |
| `language` | enum | `auto` | ISO codes; `auto` **not** forwarded |
| `response_format` | enum | `text` | `text`, `json`, `verbose_json`, `srt`, `vtt` |
| `temperature` | float | `0` | Forwarded only when ≠ 0 |
| `prompt` | string | — | Optional style guide |

---

### `openai-translate`

| Field | Value |
|-------|-------|
| `id` | `openai-translate` |
| `displayName` | OpenAI Audio Translate |
| `apiEndpoint` | `/v1/audio/translations` |
| *(same provider, key, pattern)* | |

**Input ports:** `audio` (Audio, required)

**Output ports:** `text` (Text, label "English Text")

**Params:** `response_format`, `temperature`, `prompt` — **no `model` param** (handler hardcodes `whisper-1`).

---

## 3. Handler pattern (Vol 2)

| Node | Handler | Transport | Base URL |
|------|---------|-----------|----------|
| `openai-stt` | `handle_openai_stt` | multipart POST | `…/v1/audio/transcriptions` |
| `openai-translate` | `handle_openai_translate` | multipart POST | `…/v1/audio/translations` |

```mermaid
flowchart TB
    subgraph Nodes
        STT[openai-stt]
        TR[openai-translate]
    end
    subgraph Handler
        H[openai_audio.py]
    end
    subgraph OpenAI
        X[POST /v1/audio/transcriptions]
        L[POST /v1/audio/translations]
    end
    STT --> H
    TR --> H
    H -->|multipart| X
    H -->|multipart| L
```

| Property | Value |
|----------|-------|
| Pattern | `sync` for both |
| STT / Translate timeout | 120s |
| Streaming | none |

---

## 4. HTTP mapping (Vol 3 — OpenAI family)

### Auth (all nodes)

```http
Authorization: Bearer <OPENAI_API_KEY>
```

Missing key → `ValueError("OPENAI_API_KEY is required")`.

### STT — multipart form

```http
POST https://api.openai.com/v1/audio/transcriptions
```

| Field | Content |
|-------|---------|
| `file` | Audio file bytes (`audio/mpeg` MIME in handler) |
| `model` | From params |
| `response_format` | From params |
| `language` | Only when ≠ `auto` |
| `prompt` | When set |
| `temperature` | Stringified float when ≠ 0 |

### Translate — multipart form

```http
POST https://api.openai.com/v1/audio/translations
```

| Field | Content |
|-------|---------|
| `file` | Audio file bytes |
| `model` | **Hardcoded** `whisper-1` |
| `response_format`, `prompt`, `temperature` | Same rules as STT |

**Validation (STT / Translate)**

| Condition | Error |
|-----------|-------|
| No `audio` | `ValueError("Audio input is required for transcription")` / `…translation` |
| File not found | `ValueError("Audio file not found: …")` |

---

## 5. SSE events

**Not applicable** — both nodes use synchronous request/response.

---

## 6. Output contract

**STT / Translate**

```json
{
  "text": {
    "type": "Text",
    "value": "transcribed or translated text"
  }
}
```

- STT/Translate: `text` format returns `response.text`; `json` / `verbose_json` parse `.text` field

---

## 7. Edge cases (required for parity)

| Condition | Behavior |
|-----------|----------|
| `temperature: 0` (STT/Translate default) | **Not** forwarded |
| `language: auto` (STT) | **Not** forwarded |
| Translate model param in UI | Ignored — always `whisper-1` |
| HTTP ≠ 200 | `RuntimeError` with `OpenAI STT/Translate error {code}` |

---

## 8. Parity oracle (fixtures + tests)

**Parity suite:** `backend/tests/test_openai_contract_fixtures.py`

| Fixture | Node |
|---------|------|
| `contracts/fixtures/handlers/openai/openai-stt-request.json` | `openai-stt` |
| `contracts/fixtures/handlers/openai/openai-translate-request.json` | `openai-translate` |

**Primary tests:** `backend/tests/test_openai_audio_handler.py`

| Area | Key tests |
|------|-----------|
| STT | `test_stt_form_data_includes_model_and_format`, `test_stt_language_auto_not_forwarded`, `test_stt_temperature_zero_is_omitted`, `test_stt_text_format_returns_raw_response_text` |
| Translate | `test_translate_model_hardcoded_to_whisper1`, `test_translate_temperature_zero_is_omitted` |
| Errors | `test_*_missing_*_raises`, `test_*_http_error_raises_runtime_error` |

---

## 9. Minimal graph (Vol 4)

**STT:** wire `audio-input` or upstream `audio` port → `audio`.

**Translate:** same wiring as STT; output is English text regardless of source language.

---

## 10. Parameter matrix (official API vs Nebula)

| Parameter | STT API | Translate API | Nebula |
|-----------|---------|---------------|--------|
| `model` | ✓ | ✓ (whisper-1 only) | STT param; translate hardcoded |
| `file` | ✓ | ✓ | `audio` port |
| `response_format` | ✓ (text/json/srt) | ✓ | both |
| `language` | ✓ | — | STT only |
| `temperature` | ✓ | ✓ | both, nonzero only |
| `prompt` | ✓ | ✓ | both |

---

## 11. Porting checklist

- [ ] Two `NodeDefinition` records match §2
- [ ] STT: multipart with `file` + form `data` dict
- [ ] Translate: multipart, `model` always `whisper-1`
- [ ] Omit `temperature` when 0; omit `language` when `auto`
- [ ] Return a `Text` port
- [ ] Error substrings match §7 / tests

---

## Changelog

| Date | Change |
|------|--------|
| 2026-07-01 | Initial gold exemplar from `openai_audio.py` + tests |
| 2026-12-31 | Text to speech left out: the OpenAI TTS node was retired in v0.2.1 |

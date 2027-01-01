"""Tests for per-provider API key validation — services.settings.validate_provider_keys
and the GET /api/health/providers endpoint.

Coverage includes every catalog credential plus Nous OAuth. Statuses distinguish
missing, configured-but-unverifiable, valid, invalid, authorization, billing,
rate-limit, and provider/network outcomes.

Covers validation contract assertions:
- VAL-INFRA-003: endpoint returns per-provider status objects with configured
  (bool), an allowed actionable status, and last_checked.
- VAL-INFRA-004: results are cached with a 5-minute TTL; a second call within
  the TTL makes no new provider API calls and returns identical timestamps.

All HTTP is mocked — no live API calls.
"""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import services.settings as settings_service  # noqa: E402
from services.credential_catalog import KEYS_AHEAD_OF_NODES, KEYS_OF_RETIRED_NODES  # noqa: E402
from services.nous_auth import (  # noqa: E402
    NousCredential,
    NousCredentialExpiredError,
    NousCredentialInvalidError,
    NousNotAuthenticatedError,
)

# Provider display name -> primary settings.json apiKeys entry.
PROVIDER_KEYS = {
    "FAL": "FAL_KEY",
    "OpenAI": "OPENAI_API_KEY",
    "Google": "GOOGLE_API_KEY",
    "Ideogram": "IDEOGRAM_API_KEY",
    "Runway": "RUNWAY_API_KEY",
    "xAI": "XAI_API_KEY",
    "Replicate": "REPLICATE_API_TOKEN",
    "ElevenLabs": "ELEVENLABS_API_KEY",
    "Anthropic": "ANTHROPIC_API_KEY",
    "OpenRouter": "OPENROUTER_API_KEY",
    "Meshy": "MESHY_API_KEY",
    "MiniMax": "MINIMAX_API_KEY",
    "QuiverAI": "QUIVER_API_KEY",
    "Krea": "KREA_API_TOKEN",
    "Krea usage": "KREA_USAGE_KEY",
    "Google Vertex": "GOOGLE_VERTEX_CREDENTIALS",
    "Higgsfield": "HIGGSFIELD_API_KEY",
    "TypeSafe": "TYPESAFE_API_KEY",
    "Exa": "EXA_API_KEY",
    "World Labs": "WORLDLABS_API_KEY",
    "BytePlus": "BYTEPLUS_API_KEY",
    "Black Forest Labs": "BFL_API_KEY",
    "Hugging Face": "HF_TOKEN",
    # Nous has no settings.json key — it resolves an OAuth credential from
    # Hermes auth files via services.nous_auth.load_nous_credential().
}

ALL_PROVIDERS = list(PROVIDER_KEYS) + ["Nous"]
# Providers health never probes over HTTP (presence-only or offline-validated).
NO_HTTP_PROBE = {"Higgsfield", "Google Vertex", "BytePlus", "Exa"}

ALLOWED_STATUSES = {
    "not_configured",
    "configured_unverified",
    "valid",
    "invalid",
    "unauthorized",
    "insufficient_credits",
    "rate_limited",
    "error",
}


# ---------------------------------------------------------------------------
# Fakes / fixtures
# ---------------------------------------------------------------------------


class _FakeResponse:
    def __init__(self, status_code: int):
        self.status_code = status_code


class _FakeAsyncClient:
    """httpx.AsyncClient stand-in: records GET requests, delegates responses."""

    def __init__(self, responder, log, **_kwargs):
        self._responder = responder
        self._log = log

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get(self, url, headers=None, **_kwargs):
        self._log.append({"url": url, "headers": dict(headers or {})})
        return self._responder(url, dict(headers or {}))


def _install_client(monkeypatch, responder) -> list[dict]:
    """Patch the httpx.AsyncClient used by services.settings; return request log."""
    log: list[dict] = []
    monkeypatch.setattr(
        settings_service.httpx,
        "AsyncClient",
        lambda **kwargs: _FakeAsyncClient(responder, log, **kwargs),
    )
    return log


def _set_keys(monkeypatch, keys: dict[str, str]) -> None:
    def fake_get_api_key(names):
        if isinstance(names, str):
            names = [names]
        for name in names:
            if keys.get(name):
                return keys[name]
        return None

    monkeypatch.setattr(settings_service, "get_api_key", fake_get_api_key)


def _deny_nous(monkeypatch) -> None:
    def _raise():
        raise NousNotAuthenticatedError("no credential in test")

    monkeypatch.setattr("services.nous_auth.load_nous_credential", _raise)


def _grant_nous(monkeypatch) -> None:
    monkeypatch.setattr(
        "services.nous_auth.load_nous_credential",
        lambda: NousCredential(
            access_token="nous-test-token",
            base_url="https://inference-api.nousresearch.com/v1",
        ),
    )


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    """Fresh cache + no configured keys/credentials for every test."""
    settings_service.clear_provider_validation_cache()
    _set_keys(monkeypatch, {})
    _deny_nous(monkeypatch)
    yield
    settings_service.clear_provider_validation_cache()


# ---------------------------------------------------------------------------
# not_configured
# ---------------------------------------------------------------------------


def test_provider_credentials_do_not_fallback_to_process_environment(
    monkeypatch, tmp_path
):
    monkeypatch.setenv("NEBULA_SETTINGS_PATH", str(tmp_path / "missing-settings.json"))
    monkeypatch.setenv("OPENAI_API_KEY", "environment-only-key")

    assert settings_service.get_api_key("OPENAI_API_KEY") is None


@pytest.mark.asyncio
async def test_all_providers_not_configured_without_keys(monkeypatch):
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    assert set(result) == set(ALL_PROVIDERS)
    for name, info in result.items():
        assert info["configured"] is False, name
        assert info["status"] == "not_configured", name
        assert info["last_checked"], name
    # No network traffic when nothing is configured.
    assert log == []


# ---------------------------------------------------------------------------
# valid / invalid / error per provider
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "provider", [name for name in PROVIDER_KEYS if name not in NO_HTTP_PROBE | {"World Labs"}]
)
async def test_valid_key_reports_valid(monkeypatch, provider):
    _set_keys(monkeypatch, {PROVIDER_KEYS[provider]: "test-key"})
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    assert result[provider]["configured"] is True
    assert result[provider]["status"] == "valid"
    assert result[provider]["last_checked"]


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["Higgsfield", "Exa"])
async def test_configured_provider_without_safe_probe_is_truthfully_unverified(
    monkeypatch, provider,
):
    _set_keys(monkeypatch, {PROVIDER_KEYS[provider]: "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    assert result[provider]["configured"] is True
    assert result[provider]["status"] == "configured_unverified"
    assert "no safe validation probe" in result[provider]["detail"]
    assert log == []


@pytest.mark.asyncio
async def test_byteplus_key_is_never_probed(monkeypatch):
    # BytePlus documents no free read-only call for a ModelArk API key; any
    # data-plane call is a generation, so the key stays unverified.
    _set_keys(monkeypatch, {"BYTEPLUS_API_KEY": "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    assert result["BytePlus"]["configured"] is True
    assert result["BytePlus"]["status"] == "configured_unverified"
    assert log == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status_code", "expected_status", "detail_fragment"),
    [
        (200, "valid", None),
        (401, "invalid", "authentication rejected"),
        (404, "unauthorized", "not API-enabled"),
        (503, "error", "HTTP 503"),
    ],
)
async def test_world_labs_credits_probe_classifies_credentials_and_availability(
    monkeypatch, status_code, expected_status, detail_fragment
):
    _set_keys(monkeypatch, {"WORLDLABS_API_KEY": "world-labs-test-key"})
    log = _install_client(
        monkeypatch,
        lambda url, headers: _FakeResponse(status_code),
    )

    result = await settings_service.validate_provider_keys()

    assert result["World Labs"]["configured"] is True
    assert result["World Labs"]["status"] == expected_status
    if detail_fragment is None:
        assert "detail" not in result["World Labs"]
    else:
        assert detail_fragment in result["World Labs"]["detail"]
    assert log == [
        {
            "url": "https://api.worldlabs.ai/marble/v1/credits",
            "headers": {"WLT-Api-Key": "world-labs-test-key"},
        }
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status_code", "expected_status", "detail_fragment"),
    [
        (200, "valid", None),
        # Live probes, 2026-10-15: a missing or made-up key gets 403 {"detail":
        # "Not authenticated"}, a malformed one 422 {"detail": "Invalid API
        # key format"}. Both are a wrong key, not a missing permission.
        (403, "invalid", "HTTP 403"),
        (422, "invalid", "HTTP 422"),
        (402, "insufficient_credits", "HTTP 402"),
        (429, "rate_limited", "HTTP 429"),
        (503, "error", "HTTP 503"),
    ],
)
async def test_bfl_credits_probe_reads_a_bad_key_as_invalid(
    monkeypatch, status_code, expected_status, detail_fragment
):
    _set_keys(monkeypatch, {"BFL_API_KEY": "bfl-test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(status_code))

    result = await settings_service.validate_provider_keys()

    bfl = result["Black Forest Labs"]
    assert bfl["configured"] is True
    assert bfl["status"] == expected_status
    if detail_fragment is None:
        assert "detail" not in bfl
    else:
        assert detail_fragment in bfl["detail"]
    assert "bfl-test-key" not in json.dumps(result)
    # The free credit-balance read, never a generation.
    assert log == [{"url": "https://api.bfl.ai/v1/credits", "headers": {"x-key": "bfl-test-key"}}]


_VALID_SERVICE_ACCOUNT = (
    '{"type": "service_account", "project_id": "demo-project",'
    ' "private_key": "-----BEGIN PRIVATE KEY-----\\nSECRETBODY\\n-----END PRIVATE KEY-----\\n",'
    ' "client_email": "veo@demo-project.iam.gserviceaccount.com"}'
)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("raw", "expected_status", "detail_fragment"),
    [
        (_VALID_SERVICE_ACCOUNT, "configured_unverified", "well-formed"),
        ("not json", "invalid", "not valid JSON"),
        ('{"type": "authorized_user"}', "invalid", "service_account"),
        ('{"type": "service_account", "project_id": "p"}', "invalid", "client_email, private_key"),
    ],
)
async def test_google_vertex_validates_service_account_json_offline(
    monkeypatch, raw, expected_status, detail_fragment
):
    _set_keys(monkeypatch, {"GOOGLE_VERTEX_CREDENTIALS": raw})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    vertex = result["Google Vertex"]
    assert vertex["configured"] is True
    assert vertex["status"] == expected_status
    assert detail_fragment in vertex["detail"]
    assert "SECRETBODY" not in vertex["detail"]
    assert log == []


@pytest.mark.asyncio
async def test_nous_valid_with_credential(monkeypatch):
    _grant_nous(monkeypatch)
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys()

    assert result["Nous"]["configured"] is True
    assert result["Nous"]["status"] == "valid"


@pytest.mark.asyncio
async def test_nous_health_cache_is_bound_to_external_credential_rotation(
    monkeypatch,
):
    current = {
        "credential": NousCredential(
            access_token="nous-token-before-rotation",
            base_url="https://inference-api.nousresearch.com/v1",
        )
    }
    monkeypatch.setattr(
        "services.nous_auth.load_nous_credential",
        lambda: current["credential"],
    )
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    first = await settings_service.validate_provider_keys()
    current["credential"] = NousCredential(
        access_token="nous-token-after-rotation",
        base_url="https://inference-api.nousresearch.com/v1",
    )
    second = await settings_service.validate_provider_keys()

    assert first["Nous"]["status"] == "valid"
    assert second["Nous"]["status"] == "valid"
    nous_requests = [item for item in log if item["url"].endswith("/models")]
    assert [item["headers"]["Authorization"] for item in nous_requests] == [
        "Bearer nous-token-before-rotation",
        "Bearer nous-token-after-rotation",
    ]


@pytest.mark.asyncio
async def test_nous_expiry_invalidates_cached_valid_health_without_network(
    monkeypatch,
):
    state = {"expired": False}

    def load() -> NousCredential:
        if state["expired"]:
            raise NousCredentialExpiredError("Nous Portal credential expired")
        return NousCredential(
            access_token="soon-expired-nous-token",
            base_url="https://inference-api.nousresearch.com/v1",
        )

    monkeypatch.setattr("services.nous_auth.load_nous_credential", load)
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    first = await settings_service.validate_provider_keys()
    state["expired"] = True
    second = await settings_service.validate_provider_keys()

    assert first["Nous"]["status"] == "valid"
    assert second["Nous"]["configured"] is True
    assert second["Nous"]["status"] == "invalid"
    assert "expired" in second["Nous"]["detail"]
    assert len([item for item in log if item["url"].endswith("/models")]) == 1


@pytest.mark.asyncio
async def test_nous_invalid_local_credential_is_controlled_without_network(
    monkeypatch,
):
    def reject() -> NousCredential:
        raise NousCredentialInvalidError(
            "No usable Nous Portal inference credential passed local validation"
        )

    monkeypatch.setattr("services.nous_auth.load_nous_credential", reject)
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    result = await settings_service.validate_provider_keys(force_refresh=True)

    assert result["Nous"]["configured"] is True
    assert result["Nous"]["status"] == "invalid"
    assert "local validation" in result["Nous"]["detail"]
    assert not [item for item in log if item["url"].endswith("/models")]


@pytest.mark.asyncio
async def test_unchanged_nous_credential_reuses_health_cache(monkeypatch):
    loads = {"count": 0}

    def load() -> NousCredential:
        loads["count"] += 1
        return NousCredential(
            access_token="stable-nous-token",
            base_url="https://inference-api.nousresearch.com/v1",
        )

    monkeypatch.setattr("services.nous_auth.load_nous_credential", load)
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    first = await settings_service.validate_provider_keys()
    second = await settings_service.validate_provider_keys()

    assert second["Nous"] == first["Nous"]
    assert loads["count"] == 2
    assert len([item for item in log if item["url"].endswith("/models")]) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "provider", [name for name in PROVIDER_KEYS if name not in NO_HTTP_PROBE | {"World Labs"}]
)
async def test_rejected_key_reports_invalid(monkeypatch, provider):
    _set_keys(monkeypatch, {PROVIDER_KEYS[provider]: "bad-key"})
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(401))

    result = await settings_service.validate_provider_keys()

    assert result[provider]["configured"] is True
    assert result[provider]["status"] == "invalid"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status_code", "expected"),
    [(403, "unauthorized"), (402, "insufficient_credits"), (429, "rate_limited")],
)
async def test_actionable_provider_statuses_are_not_mislabeled_invalid(
    monkeypatch, status_code, expected
):
    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(status_code))

    result = await settings_service.validate_provider_keys()

    assert result["FAL"]["configured"] is True
    assert result["FAL"]["status"] == expected


@pytest.mark.asyncio
async def test_unexpected_status_reports_error(monkeypatch):
    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(500))

    result = await settings_service.validate_provider_keys()

    assert result["FAL"]["configured"] is True
    assert result["FAL"]["status"] == "error"
    assert "500" in result["FAL"]["detail"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "exc",
    [httpx.ConnectError("boom"), httpx.TimeoutException("slow")],
)
async def test_network_failure_reports_error(monkeypatch, exc):
    _set_keys(monkeypatch, {"OPENAI_API_KEY": "test-key"})

    def responder(url, headers):
        raise exc

    _install_client(monkeypatch, responder)

    result = await settings_service.validate_provider_keys()

    assert result["OpenAI"]["configured"] is True
    assert result["OpenAI"]["status"] == "error"
    assert result["OpenAI"]["detail"]


@pytest.mark.asyncio
@pytest.mark.parametrize("respond, expected", [
    (lambda url, headers: _FakeResponse(401), "invalid"),  # the live probe's made-up-key reply
    (lambda url, headers: _FakeResponse(200), "valid"),
    (lambda url, headers: (_ for _ in ()).throw(httpx.ConnectError("api.typesafe.ai unreachable")), "error"),
    (lambda url, headers: (_ for _ in ()).throw(httpx.TimeoutException("slow")), "error"),
])
async def test_typesafe_key_check_tells_a_bad_key_from_a_network_failure(monkeypatch, respond, expected):
    key = "ts-live-secret-123"
    _set_keys(monkeypatch, {"TYPESAFE_API_KEY": key})
    log = _install_client(monkeypatch, respond)

    result = await settings_service.validate_provider_keys()

    assert result["TypeSafe"]["configured"] is True
    assert result["TypeSafe"]["status"] == expected
    assert key not in json.dumps(result)
    assert [entry["url"] for entry in log if "typesafe" in entry["url"]] == ["https://api.typesafe.ai/v1/models"]


# ---------------------------------------------------------------------------
# Per-provider request shape (URL + auth header)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_each_provider_uses_its_own_endpoint_and_auth(monkeypatch):
    _set_keys(monkeypatch, {env: f"key-for-{env}" for env in PROVIDER_KEYS.values()})
    _grant_nous(monkeypatch)
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    await settings_service.validate_provider_keys()

    # Higgsfield remains presence-only because it has no safe, non-billable
    # probe. World Labs uses its authenticated credit-balance read.
    assert len(log) == len(ALL_PROVIDERS) - len(NO_HTTP_PROBE)
    by_url = {req["url"]: req["headers"] for req in log}

    fal = by_url["https://api.fal.ai/v1/models?limit=1"]
    assert fal["Authorization"] == "Key key-for-FAL_KEY"

    openai = by_url["https://api.openai.com/v1/models"]
    assert openai["Authorization"] == "Bearer key-for-OPENAI_API_KEY"

    google_url = next(u for u in by_url if u.startswith("https://generativelanguage.googleapis.com/"))
    assert by_url[google_url]["x-goog-api-key"] == "key-for-GOOGLE_API_KEY"

    ideogram = by_url["https://api.ideogram.ai/models"]
    assert ideogram["Api-Key"] == "key-for-IDEOGRAM_API_KEY"

    runway = by_url["https://api.dev.runwayml.com/v1/organization"]
    assert runway["Authorization"] == "Bearer key-for-RUNWAY_API_KEY"
    assert "X-Runway-Version" in runway

    xai = by_url["https://api.x.ai/v1/models"]
    assert xai["Authorization"] == "Bearer key-for-XAI_API_KEY"

    replicate = by_url["https://api.replicate.com/v1/models"]
    assert replicate["Authorization"] == "Bearer key-for-REPLICATE_API_TOKEN"

    elevenlabs = by_url["https://api.elevenlabs.io/v1/user"]
    assert elevenlabs["xi-api-key"] == "key-for-ELEVENLABS_API_KEY"

    anthropic = by_url["https://api.anthropic.com/v1/models?limit=1"]
    assert anthropic["x-api-key"] == "key-for-ANTHROPIC_API_KEY"
    assert anthropic["anthropic-version"] == "2023-06-01"

    openrouter = by_url["https://openrouter.ai/api/v1/key"]
    assert openrouter["Authorization"] == "Bearer key-for-OPENROUTER_API_KEY"

    meshy = by_url["https://api.meshy.ai/openapi/v1/balance"]
    assert meshy["Authorization"] == "Bearer key-for-MESHY_API_KEY"

    minimax = by_url["https://api.minimaxi.com/v1/models/MiniMax-M2.7"]
    assert minimax["Authorization"] == "Bearer key-for-MINIMAX_API_KEY"

    quiver = by_url["https://api.quiver.ai/v1/models"]
    assert quiver["Authorization"] == "Bearer key-for-QUIVER_API_KEY"

    krea = by_url["https://api.krea.ai/styles"]
    assert krea["Authorization"] == "Bearer key-for-KREA_API_TOKEN"

    typesafe = by_url["https://api.typesafe.ai/v1/models"]
    assert typesafe == {"Authorization": "Bearer key-for-TYPESAFE_API_KEY"}

    bfl = by_url["https://api.bfl.ai/v1/credits"]
    assert bfl == {"x-key": "key-for-BFL_API_KEY"}

    world_labs = by_url["https://api.worldlabs.ai/marble/v1/credits"]
    assert world_labs["WLT-Api-Key"] == "key-for-WORLDLABS_API_KEY"

    # Hugging Face: the free, read-only whoami (never a Space, never quota).
    hugging_face = by_url["https://huggingface.co/api/whoami-v2"]
    assert hugging_face == {"Authorization": "Bearer key-for-HF_TOKEN"}

    nous = by_url["https://inference-api.nousresearch.com/v1/models"]
    assert nous["Authorization"] == "Bearer nous-test-token"


def test_provider_checks_cover_every_catalog_credential():
    import json

    definitions = json.loads(
        (Path(__file__).resolve().parents[1] / "data" / "node_definitions.json").read_text()
    )
    catalog_keys: set[str] = set()
    for definition in definitions.values():
        names = definition.get("envKeyName", [])
        if isinstance(names, str):
            names = [names]
        catalog_keys.update(name for name in names if name)
        # A keyless route's optional key (HF_TOKEN) is checked once saved too.
        for route in definition.get("routes") or []:
            catalog_keys.update(name for name in route.get("optionalKeys") or [] if name)

    health_keys = {
        key
        for check in settings_service.PROVIDER_CHECKS.values()
        for key in check.key_names
    }
    # GOOGLE_VERTEX_CREDENTIALS is a Settings credential that may be read by
    # a handler as an alternate route without being a node's envKeyName.
    optional = {"GOOGLE_VERTEX_CREDENTIALS"}
    assert health_keys - optional == (catalog_keys | KEYS_AHEAD_OF_NODES | KEYS_OF_RETIRED_NODES) - optional
    # A key ahead of its nodes is still checked by health once it is saved.
    assert KEYS_AHEAD_OF_NODES <= health_keys


def test_settings_health_rows_find_their_check_by_name():
    # Settings looks up a key's health entry by PROVIDER_KEY_LABELS[key]
    # (frontend/src/components/panels/settings/rowHelpers.ts), so each label
    # must be the PROVIDER_CHECKS name that probes that key.
    import re

    source = (Path(__file__).resolve().parents[2] / "frontend/src/lib/providerReadiness.ts").read_text()
    block = re.search(r"PROVIDER_KEY_LABELS[^=]*= \{([\s\S]*?)\};", source)
    assert block, "PROVIDER_KEY_LABELS literal not found"
    labels = dict(re.findall(r"([A-Z0-9_]+): '([^']+)'", block.group(1)))
    names_by_key = {
        key: name for name, check in settings_service.PROVIDER_CHECKS.items() for key in check.key_names
    }
    assert labels, "no labels parsed"
    for key, label in labels.items():
        assert names_by_key.get(key) == label, key


# ---------------------------------------------------------------------------
# Caching (VAL-INFRA-004)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_second_call_within_ttl_returns_cached_identical_timestamp(monkeypatch):
    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    first = await settings_service.validate_provider_keys()
    second = await settings_service.validate_provider_keys()

    # Exactly one HTTP request total — the second call was served from cache.
    assert len(log) == 1
    assert second == first
    assert second["FAL"]["last_checked"] == first["FAL"]["last_checked"]


@pytest.mark.asyncio
async def test_cache_expires_after_ttl(monkeypatch):
    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    clock = {"now": 1_000.0}
    monkeypatch.setattr(settings_service, "_monotonic", lambda: clock["now"])

    await settings_service.validate_provider_keys()
    assert len(log) == 1

    # Within TTL: still cached.
    clock["now"] += settings_service.PROVIDER_CHECK_TTL_SECONDS - 1
    await settings_service.validate_provider_keys()
    assert len(log) == 1

    # Past TTL: re-validates against the provider API.
    clock["now"] += 2
    await settings_service.validate_provider_keys()
    assert len(log) == 2


@pytest.mark.asyncio
async def test_force_refresh_bypasses_cache(monkeypatch):
    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    await settings_service.validate_provider_keys()
    await settings_service.validate_provider_keys(force_refresh=True)

    assert len(log) == 2


# ---------------------------------------------------------------------------
# Endpoint: GET /api/health/providers (VAL-INFRA-003, VAL-INFRA-004)
# ---------------------------------------------------------------------------


def test_endpoint_returns_per_provider_status_objects(monkeypatch):
    from fastapi.testclient import TestClient
    from main import app

    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    client = TestClient(app)
    resp = client.get("/api/health/providers")

    assert resp.status_code == 200
    body = resp.json()
    assert "providers" in body
    providers = body["providers"]

    # Contract minimum: FAL, OpenAI, Google present.
    for name in ("FAL", "OpenAI", "Google"):
        assert name in providers
    # Full roster.
    assert set(providers) == set(ALL_PROVIDERS)

    for name, info in providers.items():
        assert isinstance(info["configured"], bool), name
        assert info["status"] in ALLOWED_STATUSES, name
        assert info["last_checked"], name

    assert providers["FAL"]["status"] == "valid"
    assert providers["OpenAI"]["status"] == "not_configured"


def test_endpoint_caches_results_between_calls(monkeypatch):
    from fastapi.testclient import TestClient
    from main import app

    _set_keys(monkeypatch, {"FAL_KEY": "test-key", "OPENAI_API_KEY": "bad-key"})
    responder_calls = {"n": 0}

    def responder(url, headers):
        responder_calls["n"] += 1
        return _FakeResponse(200 if "fal" in url else 401)

    _install_client(monkeypatch, responder)

    client = TestClient(app)
    first = client.get("/api/health/providers").json()
    second = client.get("/api/health/providers").json()

    # No new provider API calls on the second request; identical payload.
    assert responder_calls["n"] == 2  # FAL + OpenAI, once each
    assert second == first
    for name in ALL_PROVIDERS:
        assert second["providers"][name]["last_checked"] == first["providers"][name]["last_checked"]

    assert first["providers"]["FAL"]["status"] == "valid"
    assert first["providers"]["OpenAI"]["status"] == "invalid"


# ---------------------------------------------------------------------------
# Cache invalidation on settings save (fix-n-03)
# ---------------------------------------------------------------------------


def test_settings_save_clears_provider_validation_cache(monkeypatch, person):
    """PUT /api/settings must drop the provider-validation cache so the next
    GET /api/health/providers revalidates instead of serving stale status
    for up to the 5-minute TTL after an API key change."""
    from fastapi.testclient import TestClient
    import main as main_module

    _set_keys(monkeypatch, {"FAL_KEY": "test-key"})
    log = _install_client(monkeypatch, lambda url, headers: _FakeResponse(200))

    # Keep the endpoint off the real settings.json.
    monkeypatch.setattr(main_module, "load_settings", lambda: {"apiKeys": {}})
    saved: list[dict] = []
    monkeypatch.setattr(main_module, "save_settings", lambda s: saved.append(s))

    client = TestClient(main_module.app, headers=person.headers)

    # Populate the cache via the health endpoint (one FAL HTTP call).
    first = client.get("/api/health/providers").json()
    assert first["providers"]["FAL"]["status"] == "valid"
    assert settings_service._provider_check_cache, "cache should be populated"
    assert len(log) == 1

    resp = client.put("/api/settings", json={"apiKeys": {"FAL_KEY": "rotated-key"}})
    assert resp.status_code == 200
    assert resp.json() == {"status": "saved"}
    assert saved, "endpoint should still persist the merged settings"

    # The save dropped the cache...
    assert settings_service._provider_check_cache == {}

    # ...so the next health poll revalidates against the provider API
    # (new HTTP traffic instead of a cached payload).
    second = client.get("/api/health/providers").json()
    assert len(log) == 2
    assert second["providers"]["FAL"]["status"] == "valid"


# ---------------------------------------------------------------------------
# Cache generation / mid-flight clear race (misc-provider-cache-race)
# ---------------------------------------------------------------------------


def test_clear_provider_validation_cache_increments_generation():
    """Each clear bumps the cache generation counter so in-flight validation
    calls can detect that their results became stale mid-flight."""
    before = settings_service._provider_cache_generation
    settings_service.clear_provider_validation_cache()
    assert settings_service._provider_cache_generation == before + 1


@pytest.mark.asyncio
async def test_in_flight_result_not_cached_when_cache_cleared_mid_flight(monkeypatch):
    """Race: a provider validation HTTP call is in flight when a settings save
    clears the cache. The in-flight (pre-save) result must NOT repopulate the
    cache — the next health poll must revalidate against the provider."""
    _set_keys(monkeypatch, {"FAL_KEY": "old-key"})

    request_in_flight = asyncio.Event()
    release_response = asyncio.Event()
    request_count = {"n": 0}

    class _BlockingClient:
        """Fake client whose GET blocks until the test releases it."""

        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def get(self, url, headers=None, **_kwargs):
            request_count["n"] += 1
            request_in_flight.set()
            await release_response.wait()
            return _FakeResponse(200)

    monkeypatch.setattr(
        settings_service.httpx,
        "AsyncClient",
        lambda **kwargs: _BlockingClient(**kwargs),
    )

    task = asyncio.create_task(settings_service.validate_provider_keys())
    await request_in_flight.wait()  # provider HTTP call is now in flight

    # Mid-flight: a settings save clears the validation cache.
    settings_service.clear_provider_validation_cache()

    release_response.set()
    result = await task

    # The caller still receives the result it computed...
    assert result["FAL"]["status"] == "valid"
    # ...but the stale in-flight result was NOT stored in the cache.
    assert settings_service._provider_check_cache == {}

    # The next health poll revalidates (new HTTP traffic) instead of serving
    # the discarded pre-save result, and repopulates the cache.
    second = await settings_service.validate_provider_keys()
    assert request_count["n"] == 2
    assert second["FAL"]["status"] == "valid"
    assert "FAL" in settings_service._provider_check_cache

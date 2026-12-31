"""The design's line for a provider's answer, from one shared table.

The design's copy for a provider's HTTP failure, one table for every handler:

- 401/403: "{Provider} didn't accept your API key. Check it in Settings, then
  run the node again."
- 402 / insufficient credits: "Your {Provider} account is out of credits.
  Add credits, then run the node again."
- 429: "{Provider} is busy. Wait a moment, then run the node again."
- 5xx: "{Provider} is having trouble right now. Try again in a few minutes."
- empty or malformed answers: "{Provider} didn't return a result. Run the
  node again."

Design: "Raw provider text stays behind Details in every case." So the card shows
the line and keeps the exception text behind Details (the event's
``provider_text``); agents, MCP, the run record and the journal read the
exception text word for word, as before.

Where it applies: one place, :func:`card_line`, which the engine calls for a
node's run error (both ErrorEvent sites in execution/engine.py) and a Cinema
scene for a failed shot (handlers/cinema_scene.py). It knows the node, its
params and the keys, so it can name the provider the run actually called:

1. A handler's own person line always wins (execution/person_line.py).
2. Moderation keeps its own card: no line for a blocked run.
3. The status, from the call, never from the text: the
   status a handler attached where the provider's own API answered
   (person_line.with_api_status), else a typed provider error's own
   ``status_code`` or ``status`` (BFLError, BytePlusError, QuiverError,
   TypeSafeError). A number in the text, the provider's body included, is
   never read as one: "Prompt is too long: 500 characters over" is not a 500,
   and a presigned storage upload's 403 (which attaches none) is not the
   provider refusing the key. httpx's own HTTPStatusError is a download of a
   result or an input URL (every raise_for_status() call is one), not the
   provider's API, so it names no provider and keeps today's line.
4. Credits a provider signals without the status: the classifier's quota
   words win the status (OpenAI answers an exhausted quota with a 429
   "insufficient_quota"), and its rate-limit words read as busy. Its auth
   words read as a rejected key only for an API refusal: a 401/403 the API
   answered, or a typed auth error (an exception class named for one, like
   an SDK's AuthenticationError). Words alone, a re-raised message or a
   job's own error, keep today's line.
   A terminal job failure (the provider took the job, then reported it
   failed, cancelled or expired) is marked where it is raised
   (person_line.as_job_failure). It takes only the credits line: the key and
   the service already answered, so a status or an auth word inside the
   job's error is about the job, and the card keeps today's line.
5. Who answered: the provider the text names first ("Meshy submit failed",
   "Veo (Vertex) ...", "Grok ..."), else the route the run took
   (services/node_route.select_route: a provider switcher's choice, or
   Auto's), named the way Settings names its key (person_line.KEY_NAMES).
   A run on the signed-in Krea plan has no key, so a rejected key there keeps
   today's line.

A failure whose status or provider Nebula can't tell keeps today's line: the
classifier's, or the design's general one.
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any, NamedTuple

from execution.error_classifier import _QUOTA_MARKERS, _RATE_MARKERS, classify_error
from execution.person_line import (KEY_NAMES, api_status, carries_provider_text, is_job_failure, key_name, person_line,
                                   status_line)


class CardLine(NamedTuple):
    """What a run error's card says: the person's line (None: the card's
    fallback) and whether the exception text, behind Details, carries the
    provider's own words."""
    person: str | None
    provider_text: bool
    # Who the run called, from the route it took: the design's general
    # line names them ("Details shows what {Provider} said."). Never read
    # from the error's text. None for a node that calls no provider, or a
    # failure that provider never answered (card_line).
    provider: str | None = None


# An answer with no result in it, or one Nebula couldn't read.
_NO_RESULT = re.compile(
    r"\breturned no\b|\bdid not return\b|\bdidn't return\b|\bwithout returning\b|\bcompleted but (?:no|returned no)\b"
    r"|\bsucceeded (?:but returned no|without)\b|\breturned non-JSON\b|\breturned (?:an )?unexpected (?:answer|response)\b"
    r"|\bresult missing\b|\bcompleted without\b|\b(?:ended|closed) without a\b|\breturned an empty\b"
    r"|\bwith no data\b|\bSuccess but no\b|\bReady but returned no\b",
    re.I,
)

# A key the provider says is missing (not refused).
_MISSING_KEY = ("missing api key", "no api key")

# Who answered, when the text names them at its start: the key Settings stores
# for them. Longer names first ("Veo (Vertex)" before "Veo").
_TEXT_PROVIDERS: tuple[tuple[str, str], ...] = (
    ("Veo (Vertex)", "GOOGLE_VERTEX_CREDENTIALS"),
    ("Black Forest Labs", "BFL_API_KEY"), ("BytePlus", "BYTEPLUS_API_KEY"), ("ElevenLabs", "ELEVENLABS_API_KEY"),
    ("OpenRouter", "OPENROUTER_API_KEY"), ("OpenAI", "OPENAI_API_KEY"), ("Replicate", "REPLICATE_API_TOKEN"),
    ("Higgsfield", "HIGGSFIELD_API_KEY"), ("Ideogram", "IDEOGRAM_API_KEY"), ("MiniMax", "MINIMAX_API_KEY"),
    ("Meshy", "MESHY_API_KEY"), ("Runway", "RUNWAY_API_KEY"), ("Krea", "KREA_API_TOKEN"),
    ("fal.ai", "FAL_KEY"), ("FAL", "FAL_KEY"), ("Grok", "XAI_API_KEY"), ("xAI", "XAI_API_KEY"),
    ("Gemini", "GOOGLE_API_KEY"), ("Lyria", "GOOGLE_API_KEY"), ("Veo", "GOOGLE_API_KEY"),
    ("QuiverAI", "QUIVER_API_KEY"), ("Quiver", "QUIVER_API_KEY"), ("World Labs", "WORLDLABS_API_KEY"),
    ("Exa", "EXA_API_KEY"),
    ("TypeSafe", "TYPESAFE_API_KEY"), ("Anthropic", "ANTHROPIC_API_KEY"), ("Claude", "ANTHROPIC_API_KEY"),
)


def http_status(exc: BaseException) -> int | None:
    """The provider API's HTTP status `exc` was raised with, or None: the one
    the raise attached (person_line.with_api_status), else a typed provider
    error's own. Never read from the text (module docstring, 3)."""
    import httpx

    if isinstance(exc, httpx.HTTPStatusError):
        return None  # a download, not the provider's API (module docstring, 3)
    attached = api_status(exc)
    if attached is not None:
        return attached
    for attribute in ("status_code", "status"):
        value = getattr(exc, attribute, None)
        if isinstance(value, int) and not isinstance(value, bool) and 100 <= value <= 599:
            return value
    return None


def _auth_error_type(exc: BaseException) -> bool:
    """A typed auth error: an SDK's AuthenticationError or PermissionDeniedError,
    or a provider client's own (QuiverAuthError)."""
    return any(re.search(r"Auth(?:entication)?Error$|PermissionDeniedError$", cls.__name__)
               for cls in type(exc).__mro__)


def failure_kind(exc: BaseException) -> str | None:
    """Which of the design's lines the failure takes (person_line.STATUS_LINES), or None."""
    import httpx

    if isinstance(exc, httpx.HTTPStatusError):
        return None
    text = str(exc)
    job = is_job_failure(exc)
    if classify_error(text, job_failure=job)[0] == "blocked":
        return None
    lowered = text.lower()
    # Words, never a status code in the text: the classifier's own category
    # also reads a bare "402" or "429", which is the text search this round removed.
    if any(marker in lowered for marker in _QUOTA_MARKERS) or "Overdue" in str(getattr(exc, "code", "") or ""):
        # BytePlus says an unpaid balance with a code, not a 402
        # (AccountOverdueError, OperationDenied.ServiceOverdue).
        return "credits"
    if job:
        return None  # the job ran: its error is about the job, not the key or the service
    status = http_status(exc)
    if status in (401, 403):
        return "key"
    if status == 402:
        return "credits"
    if status == 429:
        return "busy"
    if status is not None and 500 <= status <= 599:
        return "trouble"
    if _auth_error_type(exc):
        return "missing" if any(marker in lowered for marker in _MISSING_KEY) else "key"
    if any(marker in lowered for marker in _RATE_MARKERS):
        return "busy"
    if _NO_RESULT.search(text):
        return "no_result"
    return None


def _named_key(text: str) -> str | None:
    for name, key in _TEXT_PROVIDERS:
        if text.startswith(name) and (len(text) == len(name) or not text[len(name)].isalpha()):
            return key
    return None


def _route(definition_id: str, params: Mapping[str, Any], api_keys: Mapping[str, Any]):
    from execution.maker_routes import definition_for
    from services import node_route

    return node_route.select_route(definition_for(definition_id), params, api_keys)


def provider_line(exc: BaseException, definition_id: str, params: Mapping[str, Any],
                  api_keys: Mapping[str, Any]) -> str | None:
    """The design's line for a provider's answer, naming the provider the run called;
    None when Nebula can't tell the failure or the provider."""
    kind = failure_kind(exc)
    if kind is None:
        return None
    try:
        route = _route(definition_id, params, api_keys)
    except Exception:
        route = None
    from services import node_route

    on_plan = route is not None and route.kind == node_route.PLAN
    key = _named_key(str(exc)) or (route.key if route is not None else None)
    if key is None and on_plan:
        provider, credential = "Krea", None
    else:
        named = key_name(key) if key else None
        if named is None:
            return None
        provider, credential = named
    if kind in ("key", "missing"):
        if on_plan or credential is None:
            return None  # the signed-in Krea plan has no key to check
        return status_line(kind, provider, credential)
    return status_line(kind, provider)


def called_provider(definition_id: str, params: Mapping[str, Any] | None,
                    api_keys: Mapping[str, Any] | None) -> str | None:
    """The provider a node's run called, by the route it took with these
    params and keys (the key Settings stores for it, or the signed-in Krea
    plan): "Runway", "fal.ai". None when the node calls no provider or no
    route could start. Structural only: never read from an error's text."""
    try:
        from execution.maker_routes import definition_for
        from services import node_route

        route = _route(definition_id, params or {}, api_keys or {})
        key = route.key
        if key is None and route.kind != node_route.PLAN and route.route_id is not None:
            # A keyless route run anonymously (a Hugging Face Space without a
            # token) still called a provider: the one its optional key belongs to.
            spec = node_route.route_by_id(definition_for(definition_id), route.route_id) or {}
            if node_route.is_keyless(spec):
                key = next(iter(node_route.keys(spec.get("optionalKeys"))), None)
    except Exception:
        return None
    if route.kind == node_route.PLAN:
        return "Krea"
    named = key_name(key) if key else None
    return named[0] if named else None


def provider_answered(exc: BaseException) -> bool:
    """`exc` is about an answer the provider gave this run, by the facts the
    raise attached, never its text: an API status (with_api_status, or a
    typed provider error's own), a terminal job failure (as_job_failure), the
    provider's own words (with_provider_line), or one of the design's status-table
    kinds. A plain exception Nebula raised before sending (a saved model the
    node doesn't list, a local file, a handler bug) carries none of these,
    and neither does a download's own HTTPStatusError (module docstring, 3)."""
    return (http_status(exc) is not None or is_job_failure(exc) or carries_provider_text(exc)
            or failure_kind(exc) is not None)


def card_line(exc: BaseException, definition_id: str, params: Mapping[str, Any] | None,
              api_keys: Mapping[str, Any] | None) -> CardLine:
    """The card's line for a run error: the handler's own, else the table's
    for a provider's answer (with its text behind Details), else none; and
    who the run called, for the design's general line. Design: "Details shows what
    {Provider} said" is for a failure that names a provider, so the route's
    provider goes on the card only when that provider answered
    (provider_answered); a failure before sending reads "open Details"."""
    try:
        answered = provider_answered(exc)
    except Exception:  # the card's line must never break a run's error
        answered = False
    provider = called_provider(definition_id, params, api_keys) if answered else None
    own = person_line(exc)
    if own:
        return CardLine(own, carries_provider_text(exc), provider)
    try:
        line = provider_line(exc, definition_id, params or {}, api_keys or {})
    except Exception:  # the card's line must never break a run's error
        line = None
    return CardLine(line, True, provider) if line else CardLine(None, False, provider)


__all__ = ["CardLine", "KEY_NAMES", "called_provider", "card_line", "failure_kind", "http_status", "provider_answered",
           "provider_line"]

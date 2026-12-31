"""Idol (Speridlabs) on the maker's own Hugging Face Space: one image to a 3D
Gaussian splat (.ply), returned as a World v2 value.

The Space is ``speridlabs/idol`` (https://huggingface.co/spaces/speridlabs/idol),
a Gradio 5.49.1 app on ZeroGPU. Its API, read 2026-10-29 from
https://speridlabs-idol.hf.space/gradio_api/info (pinned in
tests/fixtures/provider_schemas/speridlabs_idol_gradio_info.json): ``/run``
takes ``image, mode, steps, cfg_scale, rescale_t, seed, randomize, gaussians``
and returns ``[Model3D file (.ply), seed, html]``. The Gradio queue protocol
(https://www.gradio.app/guides/querying-gradio-apps-with-curl): POST
``/gradio_api/call/run`` with ``{"data": [...]}`` gives an ``event_id``; GET
``/gradio_api/call/run/<event_id>`` streams server-sent events ending in
``complete`` (the outputs) or ``error``. Files go up first through POST
``/gradio_api/upload`` (multipart ``files``), which answers with the
server-side paths, the call the Gradio client makes.

Who pays: nobody bills Nebula. The route is keyless (PR #203):
without ``HF_TOKEN`` the run goes to Hugging Face's shared ZeroGPU with no
auth header; with it, the person's own ZeroGPU time
(https://huggingface.co/docs/hub/spaces-zerogpu), and past the daily quota a
PRO, Team or Enterprise account's prepaid credits, so with a token agents
propose it first (RouteSpec ``mayBillWithKey``, agent_spend.may_bill_nodes).

The one live call (2026-10-30, no token, approved by Justin) showed a run
with no token works: every request 200, 27.6 s, a valid 65,536-Gaussian
splat, the Space on ``zero-a10g`` and ``app.py`` still at ``duration=120``.
It didn't settle whether the ask is 120 s or 180 s (``spaces`` scales it by
the GPU), which pool a server-side call with no X-IP-Token draws on, the
real refusal texts (the mapping below is built against ``spaces`` 0.51.3 and
re-ruled once one is seen), or whether a fine-grained token with no
permissions applies the person's quota. docs/model-providers/speridlabs/idol.md.

The token is sent only to huggingface.co (``Authorization``) and the Space's
own host (``X-HF-Authorization``) over HTTPS, and never appears in a log line
or an error.

The ZeroGPU errors the Space can answer with are read from ``spaces`` 0.51.3
``spaces/zero/client.py`` ``schedule()`` (the package every ZeroGPU Space
runs; read 2026-10-29): see :func:`zerogpu_kind`.

``randomize`` is always sent as false: Nebula's run cache keys on the params,
so a random seed would replay one result. Change Seed for a new object.
"""
from __future__ import annotations

import asyncio
import json
import math
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any, AsyncIterator, Awaitable, Callable, Mapping
from urllib.parse import quote, urlsplit, urlunsplit

import httpx

from commons import net
from execution import run_origin
from execution.person_line import as_person_line, with_api_status, with_call_facts, with_person_line, with_provider_line
from models.events import ExecutionEvent, ProgressEvent
from models.graph import GraphNode, PortValueDict
from services.splat_ply import (
    SPLAT_PLY_MAX_BYTES,
    SPLAT_PLY_MAX_HEADER_BYTES,
    SPLAT_PLY_MAX_POINTS,
    SplatPlyError,
    SplatPlyHeader,
    parse_splat_ply_header,
    validate_splat_ply,
)

SPACE_ID = "speridlabs/idol"
SPACE_URL = "https://speridlabs-idol.hf.space"
SPACE_HOST = "speridlabs-idol.hf.space"
GRADIO_API = f"{SPACE_URL}/gradio_api"
HUB_SPACE_API = f"https://huggingface.co/api/spaces/{SPACE_ID}"
TOKEN_KEY = "HF_TOKEN"

# /run's inputs, in order, as /gradio_api/info names them (the pinned fixture).
RUN_PARAMS: tuple[str, ...] = ("image", "mode", "steps", "cfg_scale", "rescale_t", "seed", "randomize", "gaussians")
RUN_RETURNS: tuple[str, ...] = ("Model3D", "Number", "HTML")
MODES = ("Synthetic", "Real photo")
GAUSSIANS = ("65,536", "131,072", "262,144", "524,288", "1,048,576")
# The node's own values for the Space's mode labels (the route's valueMap,
# read backwards): the World's session tags use the node's words.
MODE_VALUES = {"Synthetic": "synthetic", "Real photo": "real"}

# The Space's slider bounds, from the pinned /gradio_api/info ("numeric value
# between 10 and 100" ...), and the node's own bounds for the seed, which the
# Space types as a bare integer. tests/test_speridlabs_idol.py checks these
# against the fixture and the node definition.
# key: (field label as the Inspector shows it, low, high, whole number)
PARAM_BOUNDS: dict[str, tuple[str, float, float, bool]] = {
    "steps": ("Steps", 10, 100, True),
    "cfg_scale": ("Guidance scale", 0.0, 10.0, False),
    "rescale_t": ("Time shift", 1.0, 6.0, False),
    "seed": ("Seed", 0, 2_147_483_647, True),
}
PARAM_DEFAULTS: dict[str, float] = {"steps": 50, "cfg_scale": 3.0, "rescale_t": 3.0, "seed": 42}

# Gradio's documented size limit is none (config max_file_size null); this is
# Nebula's, for an image the backend itself reads and uploads.
MAX_IMAGE_BYTES = 20_000_000
# 1,048,576 Gaussians x 68 bytes + header is 71.3 MB; the cap is the preview's.
MAX_PLY_BYTES = SPLAT_PLY_MAX_BYTES

CONNECT_TIMEOUT = 20.0
# Gradio sends a heartbeat every 15 s, so a minute of silence is a dead stream.
STREAM_READ_TIMEOUT = 60.0
# The whole wait for one result, queue included. The Space asks ZeroGPU for
# 120 s per call (app.py ``spaces.GPU(duration=120)``); queues can add more.
RUN_TIMEOUT = 15 * 60.0
# A sleeping or starting Space is given this long to come up.
WAKE_TIMEOUT = 180.0
WAKE_POLL_INTERVAL = 5.0

# huggingface_hub SpaceStage values.
_RUNNING = {"RUNNING", "RUNNING_BUILDING", "RUNNING_APP_STARTING"}
_STARTING = {"SLEEPING", "BUILDING", "APP_STARTING"}

Emit = Callable[[ExecutionEvent], Awaitable[None]]


def _log(message: str) -> None:
    print(f"[speridlabs-idol] {message}", file=sys.stderr, flush=True)


class IdolSpaceError(RuntimeError):
    """A failure on the Space's side, worded for agents (the exception text)
    and for the person (its person line)."""


# The only hosts the person's token goes to: the Hub (stage check) and this
# Space's own domain. Not any *.hf.space: anyone can make a Space.
HUB_HOST = "huggingface.co"
TOKEN_HOSTS = frozenset({HUB_HOST, SPACE_HOST})


def token_allowed(url: str) -> bool:
    """The person's HF token goes only to the Hub and the Idol Space, over HTTPS."""
    parts = urlsplit(url)
    host = (parts.hostname or "").lower().rstrip(".")
    return parts.scheme == "https" and host in TOKEN_HOSTS


def _headers(url: str, token: str | None) -> dict[str, str]:
    """The token's header for this URL, or none.

    The Hub reads ``Authorization``. The Space's own host gets
    ``X-HF-Authorization`` instead, as gradio_client (1.11.1+) and Hugging
    Face's MCP server send it: Hugging Face's Space proxy uses it for the
    caller's ZeroGPU quota and strips it, so the token stops at the proxy and
    never reaches Speridlabs' container (gradio-app/gradio PR #11700). Plain
    ``Authorization`` would be passed through to the Space's code."""
    if not token or not token_allowed(url):
        return {}
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    if host == HUB_HOST:
        return {"Authorization": f"Bearer {token}"}
    return {"X-HF-Authorization": f"Bearer {token}"}


def _scrub(text: str, token: str | None) -> str:
    """Provider text with the token cut out, in case a Space ever echoes it."""
    text = str(text)
    if token:
        text = text.replace(token, "***")
    return text[:600]


def quota_error(message: str, *, signed_in: bool) -> IdolSpaceError:
    if signed_in:
        line = ("Your Hugging Face GPU allowance is used up for now. Try again later, "
                "or raise it on Hugging Face.")
        text = f"The Idol Space refused the run: your ZeroGPU quota is used up ({message})"
    else:
        line = ANONYMOUS_ALLOWANCE_OUT
        text = ("The Idol Space refused the run: the anonymous ZeroGPU quota is used up. "
                f"Add HF_TOKEN in Settings > Providers for the person's own quota ({message})")
    return with_provider_line(IdolSpaceError(text), line)


# The anonymous-run line (design, PR #203): a run with no token that finds the
# free GPU time used up, from the quota and the Space-limit refusals alike.
# Nobody knows whose pool a server-side call with no token draws on (no
# X-IP-Token reaches the Space), so the line names no allowance numbers.
# Re-ruled once the real text is seen live.
ANONYMOUS_ALLOWANCE_OUT = ("Hugging Face’s free GPU time for Idol is used up for now. Try again later, "
                           "or add your Hugging Face token in Settings to use your own allowance.")


def gpu_busy_error(*, detail: str) -> IdolSpaceError:
    return with_provider_line(
        IdolSpaceError(f"ZeroGPU had no free GPU for the Idol Space within its queue wait; "
                       f"the quota is untouched ({detail})"),
        "Hugging Face has no free GPU for Idol right now. Try again in a few minutes.")


def space_limit_error(*, detail: str) -> IdolSpaceError:
    # Only an anonymous run reaches it (zerogpu_kind: with HF_TOKEN sent the
    # same text means the token didn't apply). No X-IP-Token reached the
    # Space, so the shared pool a call with no token draws on is out: the
    # anonymous line (design, PR #203).
    return with_provider_line(
        IdolSpaceError(f"The Idol Space has reached its own ZeroGPU limit; no X-IP-Token reached it, so the run "
                       f"drew on the shared pool a call with no token uses ({detail})"),
        ANONYMOUS_ALLOWANCE_OUT)


def token_not_applied_error(*, detail: str) -> IdolSpaceError:
    return with_provider_line(
        IdolSpaceError("HF_TOKEN was sent, but ZeroGPU ran the Idol Space without it (no X-IP-Token reached "
                       f"the Space) and hit the anonymous limit ({detail})"),
        "It ran without your Hugging Face token and hit the free allowance. "
        "Check your token in Settings, then try again.")


def duration_token_not_applied_error(*, detail: str) -> IdolSpaceError:
    # A duration refusal with HF_TOKEN sent can mean the token didn't apply
    # (spaces then gives the anonymous cap), or that a free ("regular")
    # account's per-task cap, which isn't published, is under the Space's
    # ask. The text is the same for both (spaces 0.51.3 zero/client.py), so
    # the first live run settles it; until then the token line is shown (design).
    return with_provider_line(
        IdolSpaceError("HF_TOKEN was sent, but ZeroGPU refused the Idol Space's per-run GPU ask as over the "
                       "maximum: either the token didn't apply, or a free account's per-task cap is under the ask "
                       f"({detail})"),
        "It ran without your Hugging Face token and hit the free allowance. "
        "Check your token in Settings, then try again.")


def duration_error(*, detail: str, signed_in: bool) -> IdolSpaceError:
    # The signed-in line isn't used today: a signed-in duration refusal reads
    # as a token that didn't apply (duration_token_not_applied_error). It
    # stays for the first live run to confirm or replace.
    if signed_in:
        return with_provider_line(
            IdolSpaceError(f"The Idol Space asks ZeroGPU for more time per run than this Hugging Face "
                           f"account allows ({detail})"),
            "It needs more GPU time per run than your Hugging Face account allows. "
            "Raise your allowance on Hugging Face, then try again.")
    return with_provider_line(
        IdolSpaceError(f"The Idol Space asks ZeroGPU for more time per run than the anonymous allowance "
                       f"gives; add HF_TOKEN in Settings > Providers ({detail})"),
        "It needs more GPU time per run than the free allowance gives. "
        "Add your Hugging Face token in Settings, then try again.")


# spaces/zero/client.py's fixed texts (0.51.3). "exceeded your … quota" and
# "runs limit" are the caller's own quota (or, with no account, their IP's);
# "too many ZeroGPU credits" is a PRO account's prepaid credits all held by
# running tasks. "No GPU was available after 60s" is a full queue, unless it
# comes with EXAMPLES_RETRY_MESSAGE, which spaces adds only when no
# X-IP-Token reached the Space: then, like "Space app has reached its GPU
# limit", it is the Space's own limit, or (with HF_TOKEN sent) the token
# didn't apply. "The requested GPU duration (…s) is larger than the maximum
# allowed" is the Space's per-run ask (app.py duration=120) over the tier's cap.
_OWN_QUOTA = re.compile(r"exceeded your .*quota|runs limit|too many zerogpu credits")
_NO_IP_TOKEN = "re-running outside of examples"
# spaces' quota texts for an X-IP-Token with no account behind it ("Falling
# back to IP-based quotas", meta.auth is None): the bare label "your ZeroGPU
# quota" (an account's says "your free ZeroGPU quota" or "your Pro ZeroGPU
# quota") and, on an API call, this suffix. With HF_TOKEN sent, either means
# the token didn't apply (PR #203, spaces 0.51.3 zero/client.py).
_IP_ONLY_QUOTA = ("authenticate with a hugging face token", "exceeded your zerogpu quota")


def zerogpu_kind(message: str, *, signed_in: bool) -> str | None:
    """Which ZeroGPU refusal the Space's error text is: "quota", "busy",
    "space-limit", "token-not-applied", "duration", or None for another error."""
    lowered = message.lower()
    if "requested gpu duration" in lowered and "larger than the maximum allowed" in lowered:
        return "duration"
    if signed_in and any(text in lowered for text in _IP_ONLY_QUOTA):
        return "token-not-applied"
    if _OWN_QUOTA.search(lowered):
        return "quota"
    no_ip_token = "reached its gpu limit" in lowered or (
        "no gpu was available" in lowered and _NO_IP_TOKEN in lowered)
    if no_ip_token:
        return "token-not-applied" if signed_in else "space-limit"
    if "no gpu was available" in lowered:
        return "busy"
    return None


def classify_space_error(message: Any, *, signed_in: bool, token: str | None = None) -> IdolSpaceError:
    """The Space's ``error`` event (a gr.Error message, or null) as Nebula's error."""
    text = _scrub(message if isinstance(message, str) else json.dumps(message), token) if message else ""
    kind = zerogpu_kind(text, signed_in=signed_in) if text else None
    if kind == "quota":
        return quota_error(text, signed_in=signed_in)
    if kind == "busy":
        return gpu_busy_error(detail=text)
    if kind == "space-limit":
        return space_limit_error(detail=text)
    if kind == "token-not-applied":
        return token_not_applied_error(detail=text)
    if kind == "duration":
        if signed_in:
            return duration_token_not_applied_error(detail=text)
        return duration_error(detail=text, signed_in=False)
    if "upload an image" in text.lower():
        return with_person_line(IdolSpaceError("The Idol Space got no image (it said: upload an image)"),
                                "The image Idol got is empty. Check the node that makes it, then run Idol again.")
    if text:
        error = IdolSpaceError(f"The Idol Space returned an error: {text}")
        return with_provider_line(
            error, "Idol couldn’t make a 3D object from this image. Try another image, or open Details to see why.")
    return with_person_line(
        IdolSpaceError("The Idol Space stopped the run without saying why (Gradio error event with no message)"),
        "Idol stopped without saying why. Try again in a minute.")


# The builders below take their detail by keyword: the error copy guards
# (tests/test_error_copy_round3c2.py) read each builder's own return, which
# carries the person's line, not its call sites.
def signature_error(*, detail: str) -> IdolSpaceError:
    # The detail can carry the Space's own answer (a 422 body): behind Details.
    return with_provider_line(
        IdolSpaceError(f"The Idol Space's API changed ({detail}); Nebula's node no longer matches it"),
        "Idol changed on Hugging Face and this version of Nebula can’t run it. Update Nebula, then try again.")


def check_signature(info: Any) -> None:
    """Refuse to call a /run whose inputs or outputs differ from the pinned ones."""
    try:
        run = info["named_endpoints"]["/run"]
        names = tuple(p["parameter_name"] for p in run["parameters"])
        returns = tuple(str(r.get("component") or "") for r in run["returns"])
        by_name = {p["parameter_name"]: p for p in run["parameters"]}
        modes = tuple(by_name["mode"]["type"]["enum"])
        gaussians = tuple(by_name["gaussians"]["type"]["enum"])
    except (KeyError, TypeError, IndexError):
        raise signature_error(detail="its /run endpoint is missing or unreadable") from None
    if names != RUN_PARAMS:
        raise signature_error(detail=f"/run takes {', '.join(names)}, not {', '.join(RUN_PARAMS)}")
    if tuple(r.lower() for r in returns) != tuple(r.lower() for r in RUN_RETURNS):
        raise signature_error(detail=f"/run returns {', '.join(returns)}, not {', '.join(RUN_RETURNS)}")
    if modes != MODES or gaussians != GAUSSIANS:
        raise signature_error(detail="its Input type or Gaussians choices changed")


def space_down_error(*, stage: str) -> IdolSpaceError:
    return with_person_line(
        IdolSpaceError(f"The Idol Space is {stage.lower().replace('_', ' ')} on Hugging Face, so it can't run"),
        "Idol isn’t running on Hugging Face right now. Try again later.")


def space_starting_error(*, stage: str) -> IdolSpaceError:
    return with_person_line(
        IdolSpaceError(f"The Idol Space is still {stage.lower().replace('_', ' ')} after {int(WAKE_TIMEOUT)} s"),
        "Idol is still starting on Hugging Face. Try again in a few minutes.")


def timeout_error(*, what: str) -> IdolSpaceError:
    return with_person_line(IdolSpaceError(f"The Idol Space didn't answer in time ({what})"),
                            "Idol took too long to answer. Try again in a few minutes.")


class IdolProposalNeeded(run_origin.ProposalNeeded):
    """An agent's run reached an Idol node that would call the Space with the
    person's Hugging Face token set: stopped before any request (Justin
    decided, 2026-10-31). Worded for agents (the text) and for the person
    (its person line)."""


# The person's stop line (design, PR #203), verbatim. The stop is intended, not a failure.
# The card shows WAITING under its own neutral heading ("Waiting for you to
# run it", frontend nodeErrorCopy, by the event's category "waiting").
AGENT_STOP_PERSON = ("An agent’s run stopped here because this node could bill your Hugging Face account, and only "
                     "you can start that. Run the node yourself to go ahead.")


# The person's line (design, PR #203), verbatim, for Run clicked in a canvas tab
# that isn't connected as the person, with the token set (the same stop, under
# the same heading; only the body differs).
TAB_STOP_PERSON = ("This node could bill your Hugging Face account, so only you can run it. You can run it when this "
                   "tab is connected as you.")


def agent_stop_text(name: str) -> str:
    """What agents read (MCP, the CLI, the run's result, the events) when
    their run stopped at ``name``, the node's name as the canvas shows it
    (design, PR #203, verbatim)."""
    return (f"“{name}” wasn’t run. Nodes that call Hugging Face with the person’s token can bill their account, "
            f"so only the person can run them. Ask them to run “{name}”, or carry on without it.")


def agent_call_stop(node: GraphNode) -> IdolProposalNeeded:
    """The stop at the call (run_idol), named as the canvas names the node
    (run_origin.RunOrigin.node_name: its label when renamed, else its
    type's). The stop line (design), then how the agent asks: the agent is
    told to propose the run (Justin decided, 2026-10-31), in its reader's
    words with the node's id; a quick run, which has no canvas node, says how
    to add one and propose it (main._quick_propose_hint)."""
    from services import agent_spend

    origin = run_origin.current()
    name = origin.node_name(node.id) if origin is not None else None
    surface = origin.surface if origin is not None else "mcp"
    ask = origin.ask if origin is not None and origin.ask else agent_spend.propose_hint([node.id], surface)
    person = TAB_STOP_PERSON if origin is not None and origin.tab else AGENT_STOP_PERSON
    return with_person_line(IdolProposalNeeded(f"{agent_stop_text(name or 'Idol')} {ask}"), person)


def token_refused(*, status: int = 401) -> IdolSpaceError:
    return with_person_line(with_api_status(IdolSpaceError(f"Hugging Face refused the HF_TOKEN ({status})"), status),
                            "Hugging Face rejected your token. Check your Hugging Face token in Settings.")


def token_bad_character() -> IdolSpaceError:
    # Nothing was sent. Leading and trailing spaces and line breaks are
    # trimmed first (a paste often carries them); what's left must be
    # printable ASCII with no space, as every Hugging Face token is.
    return with_person_line(
        IdolSpaceError("The HF_TOKEN in Settings has a character Hugging Face tokens never have "
                       "(a space, a control character or non-ASCII), so Nebula sent nothing"),
        "The token has a character Hugging Face tokens can’t have. "
        "Copy it again from Hugging Face, then paste it in Settings.")


def clean_token(raw: Any) -> str | None:
    """The token as Nebula sends it: trimmed of leading and trailing spaces,
    line breaks and invisible marks (node_route.key_text, the predicate the
    agent gate and Settings read too, so a token is set for all three or
    none), or None when nothing is left. Raises ``token_bad_character`` for
    any other character a token can't have."""
    from services import node_route

    token = node_route.key_text(raw)
    if not token:
        return None
    if not (token.isascii() and token.isprintable()) or any(ch.isspace() for ch in token):
        raise token_bad_character()
    return token


def space_missing_error(*, status: int, code: str | None) -> IdolSpaceError:
    # Hugging Face answers the same for a deleted Space and a private or
    # gated one the caller can't see; a disabled one says so in its message.
    return with_person_line(
        IdolSpaceError(f"Hugging Face reports the Idol Space (speridlabs/idol) missing: deleted, private, "
                       f"gated or disabled (Hub API answered {status}, {code or 'no error code'})"),
        "Idol isn’t on Hugging Face anymore. Use another 3D node.")


# huggingface_hub's own rule (2.4.0 utils/_http.py hf_raise_for_status). Its
# full order on an error answer: X-Error-Code RevisionNotFound, then
# EntryNotFound (neither is a missing repo), then GatedRepo, then
# X-Error-Message "Access to this resource is disabled.", then RepoNotFound on
# a bucket URL and a 404 on a job URL (neither applies to /api/spaces/{id}),
# then RepoNotFound, or a 401 on a repo API with any message but a bad
# token's. Gated, disabled and RepoNotFound each mean the caller can't use the
# Space, so the person reads the missing line, even with a token (the token is
# fine). A 404 without the RepoNotFound code is no "missing" to
# huggingface_hub either: the stage check skips it.
# https://github.com/huggingface/huggingface_hub/blob/v2.4.0/src/huggingface_hub/utils/_http.py
_BAD_TOKEN_MESSAGE = "Invalid credentials in Authorization header"
_DISABLED_MESSAGE = "Access to this resource is disabled."


def hub_says_missing(response: httpx.Response) -> bool:
    if response.status_code < 400:
        return False
    code = response.headers.get("x-error-code")
    message = response.headers.get("x-error-message")
    if code in ("RevisionNotFound", "EntryNotFound"):
        return False
    if code in ("GatedRepo", "RepoNotFound") or message == _DISABLED_MESSAGE:
        return True
    return response.status_code == 401 and message != _BAD_TOKEN_MESSAGE


def _number_text(value: float) -> str:
    return f"{int(value):,}" if float(value).is_integer() else f"{value:g}"


def param_range_error(*, key: str, label: str, low: str, high: str) -> ValueError:
    return with_person_line(
        ValueError(f"Idol's {key} must be a number from {low} to {high}"),
        f"{label} must be between {low} and {high}. Change it in the node’s settings, then run it again.")


def checked_params(params: Mapping[str, Any]) -> dict[str, float]:
    """steps, cfg_scale, rescale_t and seed, each checked against PARAM_BOUNDS
    before any request: a value out of range or not a number stops the run
    with a line that names the field."""
    checked: dict[str, float] = {}
    for key, (label, low, high, whole) in PARAM_BOUNDS.items():
        raw = params.get(key)
        if raw is None or raw == "":
            raw = PARAM_DEFAULTS[key]
        error = param_range_error(key=key, label=label, low=_number_text(low), high=_number_text(high))
        if isinstance(raw, bool):
            raise error
        try:
            value = float(raw)
        except (TypeError, ValueError, OverflowError):
            raise error from None
        if not math.isfinite(value) or not low <= value <= high or (whole and not value.is_integer()):
            raise error
        # + 0.0 turns -0.0 into 0.0, so the Space never gets "-0.0".
        checked[key] = int(value) if whole else value + 0.0
    return checked


async def wait_until_running(client: httpx.AsyncClient, token: str | None) -> None:
    """Wake a sleeping Space and wait for it, or say why it can't run.

    The Hub API reads the stage without starting anything; the first request
    to the Space's own domain is what wakes a sleeping one (GET
    /gradio_api/info, which also runs nothing)."""
    deadline = time.monotonic() + WAKE_TIMEOUT
    woke = False
    while True:
        try:
            response = await client.get(HUB_SPACE_API, headers=_headers(HUB_SPACE_API, token))
        except httpx.HTTPError as exc:
            _log(f"stage check skipped: {type(exc).__name__}")
            return
        if hub_says_missing(response):
            raise space_missing_error(status=response.status_code, code=(
                response.headers.get("x-error-code") or response.headers.get("x-error-message")))
        if response.status_code in (401, 403) and token:
            # The Hub refuses a bad or revoked token even on a public Space.
            raise token_refused(status=response.status_code)
        if response.status_code != 200:
            _log(f"stage check skipped: HTTP {response.status_code}")
            return
        try:
            stage = str((response.json().get("runtime") or {}).get("stage") or "")
        except (ValueError, AttributeError):
            return
        if not stage or stage in _RUNNING:
            return
        if stage not in _STARTING:
            raise space_down_error(stage=stage)
        if not woke:
            woke = True
            try:
                await client.get(f"{GRADIO_API}/info", headers=_headers(GRADIO_API, token))
            except httpx.HTTPError:
                pass
        if time.monotonic() >= deadline:
            raise space_starting_error(stage=stage)
        await asyncio.sleep(WAKE_POLL_INTERVAL)


async def _read_info(client: httpx.AsyncClient, token: str | None) -> Any:
    url = f"{GRADIO_API}/info"
    response = await client.get(url, headers=_headers(url, token))
    if response.status_code in (502, 503, 504):
        raise space_starting_error(stage=f"answering {response.status_code}")
    if response.status_code in (401, 403) and token:
        raise token_refused(status=response.status_code)
    if response.status_code != 200:
        raise signature_error(detail=f"GET /gradio_api/info answered {response.status_code}")
    try:
        return response.json()
    except ValueError:
        raise signature_error(detail="GET /gradio_api/info didn't answer JSON") from None


async def _image_file_data(client: httpx.AsyncClient, image: tuple[bytes, str], token: str | None) -> dict[str, Any]:
    """The Space's ImageData for the wired image: always uploaded first, under
    a neutral name, so neither the person's file name nor a URL (with any
    query string) reaches the Space."""
    content, mime = image
    name = _upload_name(mime)
    url = f"{GRADIO_API}/upload"
    response = await client.post(url, headers=_headers(url, token),
                                 files={"files": (name, content, mime or "application/octet-stream")})
    if response.status_code != 200:
        raise _upload_error(response, token)
    try:
        server_path = response.json()[0]
    except (ValueError, IndexError, KeyError, TypeError):
        server_path = None
    if not isinstance(server_path, str) or not server_path:
        raise signature_error(detail="its upload answered something other than a list of file paths")
    return {"path": server_path, "orig_name": name, "meta": {"_type": "gradio.FileData"}}


_IMAGE_EXTENSIONS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
                     "image/bmp": "bmp", "image/tiff": "tiff", "image/avif": "avif"}


def _upload_name(mime: str) -> str:
    return f"input.{_IMAGE_EXTENSIONS.get(mime.split(';', 1)[0].strip().lower(), 'png')}"


async def _read_image(value: str) -> tuple[bytes, str]:
    """The wired image's bytes and type, read the way every handler reads one
    (services/media_input.load_media): an owned output or a local file under
    the path policy, a data URI, or a public https URL fetched without
    credentials (loopback and private addresses refused)."""
    from services.media_input import load_media

    return await load_media(value, label="The image", max_bytes=MAX_IMAGE_BYTES)


def _upload_error(response: httpx.Response, token: str | None) -> IdolSpaceError:
    if response.status_code in (401, 403) and token:
        return token_refused(status=response.status_code)
    if response.status_code in (502, 503, 504):
        return space_starting_error(stage=f"answering {response.status_code}")
    return with_provider_line(with_api_status(
        IdolSpaceError(f"The Idol Space refused the image upload ({response.status_code}): "
                       f"{_scrub(response.text, token)}"), response.status_code),
        "Idol couldn’t use this image. Try another one, or open Details to see why.")


async def sse_events(response: httpx.Response) -> AsyncIterator[tuple[str, str]]:
    """(event, data) pairs from a server-sent-events stream."""
    event, data = "message", []
    async for line in response.aiter_lines():
        if line == "":
            if data:
                yield event, "\n".join(data)
            event, data = "message", []
        elif line.startswith(":"):
            continue
        elif line.startswith("event:"):
            event = line[6:].strip()
        elif line.startswith("data:"):
            data.append(line[5:].lstrip())
    if data:
        yield event, "\n".join(data)


async def _call_run(client: httpx.AsyncClient, payload: list[Any], token: str | None,
                    emit: Emit | None, node_id: str) -> list[Any]:
    url = f"{GRADIO_API}/call/run"
    response = await client.post(url, headers=_headers(url, token), json={"data": payload})
    if response.status_code in (401, 403) and token:
        raise token_refused(status=response.status_code)
    if response.status_code in (502, 503, 504):
        raise space_starting_error(stage=f"answering {response.status_code}")
    if response.status_code == 422:
        raise signature_error(detail=f"/call/run refused the request (422): {_scrub(response.text, token)}")
    if response.status_code != 200:
        raise with_provider_line(with_api_status(
            IdolSpaceError(f"The Idol Space refused the run ({response.status_code}): {_scrub(response.text, token)}"),
            response.status_code), "Idol turned down this run. Open Details to see why, then try again.")
    try:
        event_id = str(response.json()["event_id"])
    except (ValueError, KeyError, TypeError):
        raise signature_error(detail="/call/run answered no event_id") from None
    stream_url = f"{url}/{event_id}"
    beats = 0
    async with client.stream("GET", stream_url, headers=_headers(stream_url, token)) as stream:
        if stream.status_code != 200:
            await stream.aread()
            if stream.status_code in (401, 403) and token:
                raise token_refused(status=stream.status_code)
            raise with_provider_line(
                with_api_status(IdolSpaceError(f"The Idol Space's result stream answered {stream.status_code}"),
                                stream.status_code),
                "Idol stopped before sending a result. Try again in a minute.")
        async for event, data in sse_events(stream):
            if event == "complete":
                try:
                    outputs = json.loads(data)
                except ValueError:
                    raise signature_error(detail="its result wasn't JSON") from None
                if not isinstance(outputs, list) or len(outputs) != len(RUN_RETURNS):
                    raise signature_error(detail=f"/run returned {type(outputs).__name__}, not {len(RUN_RETURNS)} outputs")
                return outputs
            if event == "error":
                try:
                    message = json.loads(data) if data else None
                except ValueError:
                    message = data
                if isinstance(message, Mapping):
                    message = message.get("error") or message.get("message") or message.get("title")
                raise classify_space_error(message, signed_in=bool(token), token=token)
            if event in ("heartbeat", "generating") and emit is not None:
                beats += 1
                # No real progress from the Space: a slow creep that never claims done.
                await emit(ProgressEvent(node_id=node_id, value=min(0.9, 0.1 + 0.02 * beats)))
    raise with_person_line(IdolSpaceError("The Idol Space's result stream ended without a result"),
                           "Idol stopped before sending a result. Try again in a minute.")


def _file_url(path: str) -> str:
    """The Space's file route for a server path, URL-quoted (a ``#`` or a
    space in a path would otherwise cut or break it)."""
    return f"{GRADIO_API}/file={quote(path, safe='/')}"


def _result_url(file_data: Any) -> str:
    if not isinstance(file_data, Mapping):
        raise signature_error(detail="its first output isn't a file")
    url = file_data.get("url")
    path = file_data.get("path")
    if isinstance(url, str) and url and url != url.strip():
        # urlsplit and httpx read a padded URL differently; never guess.
        raise signature_error(detail="its result file URL has spaces around it")
    if isinstance(url, str) and url:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        if host != SPACE_HOST:
            raise signature_error(detail="its result file is served from another host")
        if parts.scheme == "https":
            return url
        if parts.scheme != "http":
            raise signature_error(detail="its result file URL isn't http or https")
        # Gradio builds the URL from the request; behind a proxy that drops
        # x-forwarded-proto it says http. The same file is on the Space's
        # https file route.
        if isinstance(path, str) and path:
            return _file_url(path)
        return urlunsplit(("https", host, parts.path, parts.query, ""))
    if isinstance(path, str) and path:
        return _file_url(path)
    raise signature_error(detail="its result file has no path")


def _too_large(*, what: str) -> IdolSpaceError:
    # ``what`` is Nebula's own measure of the file, never the Space's words.
    return with_person_line(
        IdolSpaceError(f"The Idol Space's .ply {what}"),
        "This splat is too large for Nebula to keep. Lower Gaussians in the node’s settings, then run it again.")


def _unreadable(*, detail: str) -> IdolSpaceError:
    # The reason (Nebula's own words) stays behind Details.
    return with_provider_line(IdolSpaceError(f"The Idol Space returned a .ply Nebula can't read: {detail}"),
                              "Idol sent back a file Nebula can’t read as a splat. Try again.")


def _checked_header(prefix: bytes) -> SplatPlyHeader:
    """The PLY header from the download's first bytes, checked against
    Nebula's limits before the rest of the file comes."""
    try:
        # Parsed without the point cap, so too many Gaussians reads as too
        # large (the person can lower Gaussians), not as a damaged file.
        header = parse_splat_ply_header(prefix, max_points=sys.maxsize)
    except SplatPlyError as exc:
        raise _unreadable(detail=str(exc)) from None
    if header.vertex_count > SPLAT_PLY_MAX_POINTS:
        raise _too_large(what=f"declares {header.vertex_count:,} Gaussians, above Nebula's "
                         f"{SPLAT_PLY_MAX_POINTS:,} limit")
    if header.expected_bytes > MAX_PLY_BYTES:
        raise _too_large(what=f"declares {header.expected_bytes:,} bytes, above Nebula's {MAX_PLY_BYTES:,}-byte limit")
    return header


DOWNLOAD_LINE = "Nebula couldn’t download the object from Idol. Try again in a minute."


class _PlySink:
    """Validate the bounded prefix before writing a streamed PLY chunk."""

    def __init__(self, handle: Any):
        self.handle = handle
        self.received = 0
        self.prefix = bytearray()
        self.header: SplatPlyHeader | None = None

    def validate_chunk(self, chunk: bytes) -> None:
        self.received += len(chunk)
        if self.header is None:
            remaining = SPLAT_PLY_MAX_HEADER_BYTES - len(self.prefix)
            if remaining > 0:
                self.prefix.extend(chunk[:remaining])
            if b"end_header\n" in self.prefix or len(self.prefix) >= SPLAT_PLY_MAX_HEADER_BYTES:
                self.header = _checked_header(bytes(self.prefix))
                self.prefix.clear()
        limit = self.header.expected_bytes if self.header is not None else MAX_PLY_BYTES
        if self.received > limit:
            if self.header is None:
                raise _too_large(
                    what=f"passed Nebula's {MAX_PLY_BYTES:,}-byte limit"
                )
            raise _unreadable(
                detail=f"it runs past the {self.header.expected_bytes:,} bytes its header declares"
            )

    def write(self, chunk: bytes) -> int:
        return self.handle.write(chunk)


async def _download_ply(client: httpx.AsyncClient, url: str, token: str | None,
                        destination: Path) -> SplatPlyHeader:
    """Stream through the shared IP-pinned fetcher and validate before install."""
    del client  # API clients must never connect to the provider-returned file URL.
    partial = destination.with_name(destination.name + ".part")
    try:
        with partial.open("wb") as handle:
            sink = _PlySink(handle)
            fetched = await net.safe_fetch(
                url,
                https_only=True,
                max_bytes=MAX_PLY_BYTES,
                sink=sink,
                timeout=RUN_TIMEOUT,
                first_headers=_headers(url, token),
                allow_decoded_sink=True,
                chunk_validator=sink.validate_chunk,
            )
        streamed_header = sink.header
        if streamed_header is None:
            # The whole file came before a complete header did.
            streamed_header = _checked_header(bytes(sink.prefix))
        if (
            fetched.content_encoding in ("", "identity")
            and fetched.content_length is not None
            and fetched.content_length != streamed_header.expected_bytes
        ):
            raise _unreadable(
                detail=f"Content-Length is {fetched.content_length:,} bytes, but its header "
                f"declares {streamed_header.expected_bytes:,}"
            )
        try:
            header = validate_splat_ply(partial)
        except SplatPlyError as exc:
            raise _unreadable(detail=str(exc)) from None
        partial.replace(destination)
        return header
    except net.FetchTooLarge as exc:
        if exc.declared is not None:
            raise with_call_facts(
                _too_large(
                    what=f"is {exc.declared:,} bytes, above Nebula's "
                    f"{MAX_PLY_BYTES:,}-byte limit"
                ),
                exc,
            ) from None
        raise with_call_facts(
            _too_large(
                what=f"passed Nebula's {MAX_PLY_BYTES:,}-byte limit"
            ),
            exc,
        ) from None
    except net.FetchStatus as exc:
        raise with_call_facts(
            with_provider_line(
                IdolSpaceError(
                    f"The Idol Space's .ply download answered {exc.status}"
                ),
                DOWNLOAD_LINE,
            ),
            exc,
        ) from None
    except httpx.DecodingError as exc:
        raise with_call_facts(
            with_provider_line(
                IdolSpaceError(
                    f"The Idol Space's .ply download couldn't be decoded ({exc})"
                ),
                DOWNLOAD_LINE,
            ),
            exc,
        ) from None
    except (net.FetchBlocked, net.FetchError, httpx.HTTPError, TimeoutError) as exc:
        raise with_call_facts(
            with_provider_line(
                IdolSpaceError(
                    f"The Idol Space's .ply download failed ({type(exc).__name__})"
                ),
                DOWNLOAD_LINE,
            ),
            exc,
        ) from None
    finally:
        partial.unlink(missing_ok=True)


def _gaussian_count(label: Any) -> int:
    return int(str(label).replace(",", ""))


def world_value(path: Path, *, seed: int, gaussians: int, mode: str, steps: int) -> dict[str, Any]:
    """The World v2 value for one Idol splat (frontend/src/types/spatial.ts
    WorldValueV2). Idol's ``save_ply`` writes its z-up object turned +90
    degrees about x, (x, y, z) -> (x, -z, y), so in the file up is -y (its
    own "y-up" comment notwithstanding). The front faces +x: renders of the
    Space's backpack example from each axis show its front at +x, its back at
    -x and its sides at +-z (PR #203, 2026-10-29); the input camera's
    yaw is predicted per image, so this is the typical front, not a promise.
    The object fits [-0.5, 0.5] on each axis in model units, so the unit is
    ``custom``. ``gaussians`` is the file's own count (its validated header),
    ``mode`` the node's value ("synthetic" or "real")."""
    from services.output import portable_output_ref

    uri = portable_output_ref(str(path), require_file=True)
    world_id = f"idol-{uuid.uuid4().hex[:12]}"
    coordinate_system = {
        "schemaVersion": 1, "kind": "coordinate-system", "id": "idol-object",
        "handedness": "right", "upAxis": "-y", "forwardAxis": "x",
        "unit": "custom", "metersPerUnit": 1.0, "originMeters": [0.0, 0.0, 0.0],
    }
    return {
        "schemaVersion": 2,
        "kind": "world",
        "id": world_id,
        "displayName": "Idol object",
        "coordinateSystem": coordinate_system,
        "session": {
            "schemaVersion": 1, "kind": "spatial-session", "id": world_id,
            "source": "generated", "createdAtMs": int(time.time() * 1000),
            "provider": "speridlabs", "model": "idol", "label": "Idol object",
            "tags": [f"seed:{seed}", f"gaussians:{gaussians}", f"mode:{mode}", f"steps:{steps}"],
        },
        "assets": {
            "splats": [{
                "id": "splat",
                "format": "ply",
                "asset": {"id": "splat-ply", "uri": uri, "mediaType": "application/octet-stream",
                          "byteLength": path.stat().st_size},
                "pointCount": gaussians,
            }],
        },
    }


async def run_idol(node: GraphNode, inputs: dict[str, PortValueDict], api_keys: Mapping[str, Any], *,
                   emit: Emit | None = None) -> dict[str, Any]:
    """One Idol run on the Space. ``node.params`` are already the Space's
    names and values (the route's valueMap: "Real photo", "262,144")."""
    from services.output import get_run_dir

    image = inputs.get("image")
    image_value = image.value[0] if image is not None and isinstance(image.value, list) and image.value else (
        image.value if image is not None else None)
    if not image_value:
        raise with_person_line(ValueError("Idol needs an image. Connect one, then run it again."),
                               "It needs an image. Connect one, then run it again.")
    # Settings and the settings check trim too; this is the backstop.
    token = clean_token(api_keys.get(TOKEN_KEY))
    # A run on a PRO, Team or Enterprise token can be billed by Hugging Face
    # past the daily quota ($1 per 10 GPU minutes,
    # https://huggingface.co/docs/hub/spaces-zerogpu). Justin decided
    # (2026-10-31) to gate only this call: an agent's run goes ahead, and an
    # Idol node that must call the Space with the token set stops here,
    # before anything is sent, pointing the agent at a proposal. This is the
    # one function that calls the Space, so no path reaches it without the
    # check. The person's own Run and the run an Accept approved (the
    # person's tab starts it) go on; a run whose origin wasn't recorded
    # stops (execution/run_origin.py). With no token, nothing changes.
    if token and not run_origin.by_person():
        raise agent_call_stop(node)
    params = dict(node.params)
    mode = str(params.get("mode") or MODES[0])
    gaussians_label = str(params.get("gaussians") or "262,144")
    if gaussians_label not in GAUSSIANS:
        raise as_person_line(ValueError("Idol doesn’t take this Gaussians value. Pick one from the list."))
    if mode not in MODES:
        raise as_person_line(ValueError("Idol doesn’t take this input type. Pick one from the list."))
    numbers = checked_params(params)
    steps, cfg, rescale_t, seed = numbers["steps"], numbers["cfg_scale"], numbers["rescale_t"], numbers["seed"]

    timeout = httpx.Timeout(CONNECT_TIMEOUT, read=STREAM_READ_TIMEOUT)
    _log(f"run node={node.id} signed_in={bool(token)} gaussians={gaussians_label} steps={steps}")
    # Read before the Space is touched, and outside its error mapping: a
    # refused or unreadable image says so in load_media's own words.
    picture = await _read_image(str(image_value))
    try:
        async with asyncio.timeout(RUN_TIMEOUT):
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
                await wait_until_running(client, token)
                check_signature(await _read_info(client, token))
                file_data = await _image_file_data(client, picture, token)
                payload = [file_data, mode, steps, cfg, rescale_t, seed, False, gaussians_label]
                outputs = await _call_run(client, payload, token, emit, node.id)
                used_seed = outputs[1] if isinstance(outputs[1], int) and not isinstance(outputs[1], bool) else seed
                # A uuid per file: two Idol nodes in one run share its folder,
                # and the default seed would otherwise give them one name.
                destination = get_run_dir() / (
                    f"idol-seed{used_seed}-{_gaussian_count(gaussians_label)}-{uuid.uuid4().hex[:8]}.ply")
                header = await _download_ply(client, _result_url(outputs[0]), token, destination)
    except TimeoutError:
        raise timeout_error(what=f"no result within {int(RUN_TIMEOUT // 60)} minutes") from None
    except httpx.TimeoutException as exc:
        raise timeout_error(what=type(exc).__name__) from None
    except httpx.HTTPError as exc:
        # The exception's own text can carry a request URL; the token is
        # only ever in a header, never in a URL, so the type name is enough.
        raise with_provider_line(
            IdolSpaceError(f"Nebula couldn't reach the Idol Space ({type(exc).__name__})"),
            "Nebula couldn’t reach Idol. Check your internet connection, then try again.") from None
    except asyncio.CancelledError:
        # Closing the stream (the context managers above) ends Nebula's wait.
        # Gradio's /call API has no documented cancel, so a job the Space has
        # already started may still finish there and use its GPU time.
        _log(f"cancelled node={node.id}")
        raise
    if emit is not None:
        await emit(ProgressEvent(node_id=node.id, value=1.0))
    return {
        "world": {"type": "World", "value": world_value(
            destination, seed=used_seed, gaussians=header.vertex_count, mode=MODE_VALUES[mode], steps=steps)},
    }

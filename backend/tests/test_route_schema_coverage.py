"""Every route-table node's routes send only what their provider takes.

PR 5 (hide what the provider doesn't offer): a route declares the settings
it doesn't offer (``paramVisibleWhen``), and ``node_route.route_sent_keys``
stops sending them. This test keeps those declarations honest. For every
node with a ``routes`` table, every route, every combination of the values
that control what is shown (a ``visibleWhen`` or ``paramVisibleWhen``
controller, or an ``endpointWhen`` key) and every subset of the optional
input ports (so every mode: text, image, keyframes, first/last frame,
extend), it runs the real handler against fake hosts and checks:

- the request body validates against the provider's pinned schema with
  unknown fields refused (fixtures/provider_schemas/, or the Krea catalog's
  requestSchema), after rename, valueMap and the client step;
- every setting shown with a value is one the route sends (shown keys are a
  subset of ``route_sent_keys``);
- no setting the route lists but hides with these values reaches the body
  under the provider's name.

Combinations a route stops on before any request (route_block) are skipped,
but every route must run at least once and reach every endpoint it names
(``endpoint`` and each ``endpointWhen``). No real request is made.
"""

from __future__ import annotations

import itertools
import json
import re
from typing import Any

import httpx
import pytest

from execution import route_clients, run_origin
from execution.maker_routes import translate_params
from execution.run_origin import RunOrigin
from services import node_route
from tests import test_ideogram46_nodes as ideogram
from tests.test_flux31_nodes import BFL as FLUX31
from tests.test_happywan_nodes import SCHEMAS as HAPPY_WAN
from tests.test_kling4_nodes import DRAFT, SCHEMAS as KLING4
from tests.test_flux3_nodes import AUDIO, CATALOG, CLIP, P, REF, REGISTRY, defaults, hosts_for
from tests.test_route_clients import (  # noqa: F401  (quick is an autouse fixture)
    KREA, SCHEMAS, node, ports, quick, registry_handler, validate,
)

NODES = sorted(node_id for node_id, definition in REGISTRY.items() if node_route.has_routes(definition))
BFL_REQUESTS = {**SCHEMAS["bfl"], **FLUX31}
FAL_REQUESTS = {**SCHEMAS["fal"], **KLING4, **HAPPY_WAN}
SAMPLE = {"string": "x", "text": "x", "textarea": "x", "integer": 7, "number": 7}


def _controllers(definition: dict[str, Any], route: dict[str, Any]) -> list[str]:
    """Keys whose value changes what this route shows or calls."""
    found: list[str] = []
    for param in node_route.all_param_definitions(definition):
        found += list((param.get("visibleWhen") or {}).keys())
    for condition in (route.get("paramVisibleWhen") or {}).values():
        if isinstance(condition, dict):
            found += list(condition.keys())
    for option in route.get("endpointWhen") or []:
        found += list((option.get("when") or {}).keys())
    params = {p["key"] for p in node_route.all_param_definitions(definition)}
    return sorted({key for key in found if key in params})


def _values(definition: dict[str, Any], route: dict[str, Any], key: str) -> list[Any]:
    offered = {p["key"]: p for p in node_route.route_param_definitions(definition, route["id"])}
    param = offered.get(key) or node_route.param_definition(definition, key) or {}
    if param.get("options"):
        return [option["value"] for option in param["options"]]
    if param.get("type") == "boolean":
        return [True, False]
    return [param.get("default")]


def _sample(param: dict[str, Any]) -> Any:
    if param["key"] == "element_references":
        return json.dumps([{"tag": "sky", "images": [REF, "https://example.test/sky.png"]}])
    if param.get("options"):
        return param["options"][0]["value"]
    if param.get("type") == "boolean":
        return True
    if "min" in param and param.get("type") in ("integer", "number"):
        return param["min"]
    return SAMPLE.get(param.get("type"))


def _port_value(port: dict[str, Any]) -> Any:
    if port["id"] == "draft_job_id":
        return DRAFT
    value = {"Mask": ideogram.MASK, "Image": REF, "Video": CLIP, "Audio": AUDIO, "Text": P}.get(port["dataType"])
    return [value] if port.get("multiple") and port["dataType"] != "Text" else value


def _fillings(definition: dict[str, Any]) -> list[dict[str, Any]]:
    """The required ports plus every subset of the optional ones: each mode
    a route's endpointWhen picks (and the combinations its rules refuse)."""
    inputs = definition.get("inputPorts") or []
    required = {p["id"]: _port_value(p) for p in inputs if p.get("required") or p["id"] == "prompt"}
    optional = [p for p in inputs if p["id"] not in required]
    cases = [{**required, **{p["id"]: _port_value(p) for p in subset}}
             for size in range(len(optional) + 1) for subset in itertools.combinations(optional, size)]
    # The draft replaces every generation input, including the prompt.
    if any(port["id"] == "draft_job_id" for port in optional):
        cases.append({"draft_job_id": DRAFT})
    return cases


def _endpoints(route: dict[str, Any]) -> set[str]:
    """Every endpoint a route names: its own and each endpointWhen's."""
    return {str(route["endpoint"])} | {str(option["endpoint"]) for option in route.get("endpointWhen") or []}


def _schema_for(provider: str, url: str, sent: dict[str, Any]) -> list[dict[str, Any]]:
    parsed = httpx.URL(url)
    if provider == "ideogram":
        return [ideogram.SCHEMAS[parsed.path]]
    if provider == "bfl":
        return [BFL_REQUESTS[parsed.path.removeprefix("/v1/")]]
    if provider == "fal":
        return [FAL_REQUESTS[parsed.path.removeprefix("/")]]
    if provider == "replicate":
        match = re.fullmatch(r"/v1/models/([^/]+/[^/]+)/predictions", parsed.path)
        assert match, url
        return [SCHEMAS["replicate"][match.group(1)]]
    if provider == "openrouter":
        return [SCHEMAS["openrouter"][parsed.path.removeprefix("/api/v1/") + "/" + sent["model"]]]
    if provider == "speridlabs":
        # The Space's /call/run body, from its pinned /gradio_api/info.
        from tests.speridlabs_fakes import run_schema
        assert parsed.path == "/gradio_api/call/run", url
        return [run_schema()]
    return [entry["requestSchema"] for entry in CATALOG.values() if entry["endpoint"] == parsed.path]


def _hosts(monkeypatch, provider: str, video: bool, node_id: str):
    if provider == "ideogram":
        if node_id == ideogram.LAYERIZE:
            document = {"schema_version": 1, "canvas": {"width": 2, "height": 1},
                        "layers": [{"type": "image", "image": {"url": ideogram.CDN + "/back.png"}}]}
            return ideogram.direct_hosts(monkeypatch, {"document": document})
        return ideogram.direct_hosts(monkeypatch)
    hosts = hosts_for(monkeypatch, provider, video)
    if provider == "krea":
        hosts.routes.append(("POST", KREA + "/assets", httpx.Response(200, json={"image_url": REF})))
    return hosts


def _body(request: httpx.Request) -> dict[str, Any]:
    if request.headers["content-type"].startswith("multipart/form-data"):
        return ideogram.schema_body(*ideogram.multipart(request))
    return json.loads(request.content)


def _cases() -> list[tuple[str, str, dict[str, Any], dict[str, Any]]]:
    cases = []
    for node_id in NODES:
        definition = REGISTRY[node_id]
        for route in definition["routes"]:
            offered = node_route.route_param_definitions(definition, route["id"])
            base = {**defaults(definition)}
            # A value for every offered setting that has none, so a hidden one
            # that leaked into the body would show up.
            for param in offered:
                if base.get(param["key"]) in (None, "") and _sample(param) is not None:
                    base[param["key"]] = _sample(param)
            keys = _controllers(definition, route)
            for combo in itertools.product(*(_values(definition, route, key) for key in keys)):
                for wired in _fillings(definition):
                    params = {**base, **dict(zip(keys, combo)), "_provider": route["id"]}
                    cases.append((node_id, route["id"], params, wired))
    return cases


CASES = _cases()


def test_every_route_table_node_is_covered():
    assert {"flux-2-pro", "flux-3-video", "krea-3"} <= set(NODES)
    assert len(CASES) < 4000


@pytest.mark.asyncio
@pytest.mark.parametrize("node_id", NODES)
async def test_each_route_sends_only_fields_its_provider_takes(monkeypatch, node_id):
    definition = REGISTRY[node_id]
    video = route_clients.output_port(definition)[1] == "Video"
    ran: dict[str, int] = {route["id"]: 0 for route in definition["routes"]}
    reached: dict[str, set[str]] = {route["id"]: set() for route in definition["routes"]}
    for case_node, route_id, params, wired in CASES:
        if case_node != node_id:
            continue
        route = node_route.route_by_id(definition, route_id)
        routed = node_route.with_wired_blockers(
            definition, params, {port: len(v) if isinstance(v, list) else 1 for port, v in wired.items()})
        if node_route.route_block(definition, route, routed) is not None:
            continue
        hosts = _hosts(monkeypatch, route["provider"], video, node_id)
        if route["provider"] == "ideogram" or node_id == ideogram.PRECISE:
            # Both Precise Edit routes read the source to check mask dimensions.
            wired = {k: ideogram.SOURCE if v == REF else [ideogram.SOURCE] if v == [REF] else v
                     for k, v in wired.items()}
        # The person's own run: Idol's Hugging Face call with their token set
        # is the person's alone (execution/run_origin.py), and this harness
        # checks what each route sends, not who may send it.
        with run_origin.running(RunOrigin(person=True)):
            await registry_handler(node_id)(node(node_id, **params), ports(**wired), dict(ideogram.ACCOUNT))
        posts = [r for r in hosts.requests if r.method == "POST" and "/uploads" not in str(r.url)
                 and "/files" not in str(r.url)]
        assert posts, (node_id, route_id, params)
        request = posts[-1] if route["provider"] != "replicate" else posts[0]
        sent = _body(request)
        schemas = _schema_for(route["provider"], str(request.url), sent)
        assert schemas, (node_id, route_id, str(request.url))
        body = sent["input"] if route["provider"] == "replicate" else sent
        validate(schemas[0], body)
        # Shown with a value implies sent.
        sent_keys = node_route.route_sent_keys(definition, route_id, params)
        values = node_route.effective_values(definition, params)
        route_keys = node_route.route_param_keys(definition, route_id)
        shown = {p["key"] for p in node_route.route_param_definitions(definition, route_id)
                 if node_route.param_shown(p, values, route_keys) and params.get(p["key"]) not in (None, "")}
        assert shown <= sent_keys, (node_id, route_id, sorted(shown - sent_keys))
        # Listed but hidden with these values: never in the body.
        hidden = node_route.route_param_keys(definition, route_id) - node_route.route_sent_keys(definition, route_id, routed)
        leaked = set(translate_params(route, {key: params.get(key) for key in hidden})) & set(body)
        assert not leaked, (node_id, route_id, sorted(leaked), str(request.url))
        ran[route_id] += 1
        reached[route_id].add(str(node_route.route_endpoint(definition, route, routed)))
    assert all(ran.values()), (node_id, ran)
    for route in definition["routes"]:
        assert reached[route["id"]] == _endpoints(route), (node_id, route["id"], sorted(_endpoints(route) - reached[route["id"]]))

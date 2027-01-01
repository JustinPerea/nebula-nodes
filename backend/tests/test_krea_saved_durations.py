"""v0.2.1 allowed fractional seconds on four Krea Seedance nodes."""
from __future__ import annotations

import pytest

from handlers import krea_gateway as gateway
from models.graph import GraphNode
from tests.conftest import PERSON
from tests.test_project_catalog_restore_fix2 import _create, app  # noqa: F401

DURATIONS = tuple("krea-video-bytedance-seedance-" + suffix for suffix in ("2", "2-fast", "2-mini", "2-5"))


@pytest.mark.parametrize("definition", DURATIONS)
def test_import_keeps_the_duration_so_the_person_can_choose_whole_seconds(app, definition):  # noqa: F811
    client, *_ = app
    _create(client, "Saved clips")
    response = client.post("/api/graph/import", headers=PERSON, json={
        "paramsVersion": 2, "edges": [], "nodes": [
            {"id": "n1", "definitionId": definition, "params": {"duration": 5.5}},
        ],
    })
    assert response.status_code == 200, response.text
    saved = client.get("/api/graph/export", headers=PERSON).json()
    assert saved["nodes"][0]["data"]["params"]["duration"] == 5.5


@pytest.mark.asyncio
@pytest.mark.parametrize("definition", DURATIONS)
async def test_the_job_never_rounds_or_sends_a_fractional_duration(definition):
    model = gateway._model(definition)
    assert model["requestSchema"]["properties"]["duration"]["type"] == "integer"
    node = GraphNode(id="n1", definitionId=definition, params={"prompt": "Morning", "duration": 5.5})
    with pytest.raises(ValueError, match="whole seconds"):
        await gateway._request_body(node, {}, model)
    node.params["duration"] = 6.0
    body = await gateway._request_body(node, {}, model)
    assert body["duration"] == 6 and isinstance(body["duration"], int)

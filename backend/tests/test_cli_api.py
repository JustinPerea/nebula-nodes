import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.reviewed_run import http_person
from tests.conftest import FORGED_ORIGIN, PERSON_TOKEN


@pytest.fixture
def client():
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from main import app
    return TestClient(app)

@pytest.fixture(autouse=True)
def clear_graph(client):
    client.delete("/api/graph?force=true")
    yield
    client.delete("/api/graph?force=true")


class TestNodeEndpoints:
    def test_get_all_nodes(self, client):
        resp = client.get("/api/nodes")
        assert resp.status_code == 200
        data = resp.json()
        assert "nodes" in data
        assert len(data["nodes"]) > 0
        first = data["nodes"][0]
        assert "id" in first
        assert "displayName" in first
        assert "category" in first

    def test_get_all_nodes_has_categories(self, client):
        resp = client.get("/api/nodes")
        data = resp.json()
        assert "categories" in data
        assert len(data["categories"]) > 0

    def test_get_single_node(self, client):
        resp = client.get("/api/nodes/gpt-image-1-generate")
        assert resp.status_code == 200
        data = resp.json()
        assert data["id"] == "gpt-image-1-generate"
        assert "inputPorts" in data
        assert "outputPorts" in data
        assert "params" in data

    def test_get_unknown_node_404(self, client):
        resp = client.get("/api/nodes/nonexistent")
        assert resp.status_code == 404

    def test_family_name_404_suggests_prefix_matches(self, client):
        """Asking for a family name like 'gpt-image-2' (which isn't a real
        definition id but is the natural way to reach for the family) should
        return 404 with a 'Did you mean:' list of the actual variants.

        This removes a friction point an agent hit in live dogfood — it ran
        `nebula info gpt-image-2`, got a hard "not found", then had to
        `nebula nodes | grep gpt` to discover the real ids. One round-trip
        instead of three.
        """
        resp = client.get("/api/nodes/gpt-image-2")
        assert resp.status_code == 404
        detail = resp.json()["detail"]
        assert "gpt-image-2" in detail
        assert "Did you mean" in detail
        # All four gpt-image-2 variants should be listed.
        assert "gpt-image-2-generate" in detail
        assert "gpt-image-2-edit" in detail
        assert "gpt-image-2-fal-generate" in detail
        assert "gpt-image-2-fal-edit" in detail

    def test_family_name_404_suggests_single_variant(self, client):
        """Family with one variant (e.g. 'veo' → 'veo-3') still gets a
        suggestion — user learns the real id without a second lookup."""
        resp = client.get("/api/nodes/veo")
        assert resp.status_code == 404
        detail = resp.json()["detail"]
        assert "Did you mean" in detail
        assert "veo-3" in detail

    def test_typo_404_falls_back_to_close_matches(self, client):
        """When the query doesn't prefix-match anything, fall back to
        difflib close matches so typos still get useful suggestions."""
        resp = client.get("/api/nodes/meshy-animat")  # missing final 'e'
        assert resp.status_code == 404
        detail = resp.json()["detail"]
        assert "Did you mean" in detail
        assert "meshy-animate" in detail

    def test_totally_unknown_node_404_plain_message(self, client):
        """When nothing matches at all, keep the terse original message —
        don't pad the 404 with an empty 'Did you mean:' block."""
        resp = client.get("/api/nodes/xyzzy-quux-nothing")
        assert resp.status_code == 404
        detail = resp.json()["detail"]
        assert "xyzzy-quux-nothing" in detail
        assert "not found" in detail
        assert "Did you mean" not in detail


class TestGraphEndpoints:
    def test_create_node(self, client):
        resp = client.post("/api/graph/node", json={
            "definitionId": "gpt-image-1-generate",
            "params": {"model": "gpt-image-1"},
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["id"] == "n1"
        assert data["definitionId"] == "gpt-image-1-generate"

    def test_create_multiple_nodes(self, client):
        r1 = client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        r2 = client.post("/api/graph/node", json={"definitionId": "preview", "params": {}})
        assert r1.json()["id"] == "n1"
        assert r2.json()["id"] == "n2"

    def test_export_batch_as_custom_card_with_legacy_handle_contract(self, client):
        params = {"display_name": "colors", "items_text": "red\nblue",
                  "split_mode": "by_line", "batch_size_cap": 10}
        client.post("/api/graph/node", json={"definitionId": "batch", "params": params})
        node = client.get("/api/graph/export").json()["nodes"][0]
        assert node["type"] == "batchNode"
        assert node["data"]["params"] == params
        definition = client.get("/api/nodes/batch").json()
        assert definition["inputPorts"] == []
        assert definition["outputPorts"][0]["id"] == "set"
        assert definition["outputPorts"][0]["dataType"] == "Text"

    def test_export_nous_portal_as_dynamic_node(self, client):
        client.post("/api/graph/node", json={
            "definitionId": "nous-portal-universal",
            "params": {"model": "moonshotai/kimi-k2.6"},
        })

        resp = client.get("/api/graph/export")
        assert resp.status_code == 200
        node = resp.json()["nodes"][0]
        assert node["type"] == "dynamic-node"
        assert node["data"]["isDynamic"] is True
        assert node["data"]["providerType"] == "nous"
        assert node["data"]["modelId"] == "moonshotai/kimi-k2.6"
        assert any(p["id"] == "images" and p["multiple"] is True for p in node["data"]["dynamicInputPorts"])

    def test_run_syncs_handler_mutated_params_to_cli_graph(self, client, tmp_path, monkeypatch):
        """After /api/graph/run, handler-mutated node.params should be mirrored
        back to cli_graph and visible via /api/graph/export. Regression for the
        Phase F bug where Pydantic deep-copied params into GraphNode and lost
        the video-edit handler's seeded clips + probed sourceDuration after
        execution, leaving the editor stuck in the 0-clips state forever.
        """
        from unittest.mock import AsyncMock, patch

        src = tmp_path / "src.mp4"
        src.write_bytes(b"fake")
        monkeypatch.setattr("handlers.video_edit.OUTPUT_ROOT", tmp_path)

        client.post("/api/graph/node", json={
            "definitionId": "video-input",
            "params": {"filePath": str(src)},
        })
        client.post("/api/graph/node", json={
            "definitionId": "video-edit",
            "params": {},
        })
        client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "video",
            "target": "n2", "targetHandle": "video_in",
        })

        probe_result = type("PR", (), {"duration": 7.0, "fps": 24.0, "is_vfr": False})()

        with (
            patch("handlers.video_edit.ffprobe_video", AsyncMock(return_value=probe_result)),
            patch("handlers.video_edit.run_ffmpeg", AsyncMock()),
        ):
            run_resp = client.post("/api/graph/run", json={"targetNodeId": "n2"})
        assert run_resp.status_code == 200

        export = client.get("/api/graph/export").json()
        n2 = next(n for n in export["nodes"] if n["id"] == "n2")
        # Handler seeded a full-span clip and probed metadata — both must
        # now be visible to the frontend via export, not stuck on the
        # in-memory GraphNode that was discarded post-run.
        assert n2["data"]["params"]["sourceDuration"] == 7.0
        assert n2["data"]["params"]["sourceFps"] == 24.0
        clips = n2["data"]["params"]["clips"]
        assert len(clips) == 1
        assert clips[0]["sourceIn"] == 0.0
        assert clips[0]["sourceOut"] == 7.0

    def test_export_video_edit_as_editNode_type(self, client):
        """Frontend renders the custom EditNode card only when type=='editNode'.
        Regression for Phase F smoke: CLI-imported video-edit nodes used to
        fall through to the generic model-node renderer, hiding the trim/cut/
        speed/volume summary that's the headline portfolio moment.
        """
        client.post("/api/graph/node", json={
            "definitionId": "video-edit",
            "params": {},
        })

        resp = client.get("/api/graph/export")
        assert resp.status_code == 200
        node = resp.json()["nodes"][0]
        assert node["type"] == "editNode"
        assert node["data"]["definitionId"] == "video-edit"

    def test_export_remotion_node_as_remotionNode_type(self, client):
        """graph/export must resolve remotion-node definitionId to type=='remotionNode'.

        Regression guard: before the resolver branch was added, remotion-node
        fell through to 'model-node', which rendered the wrong React card and
        hid the manifest editor UI.
        """
        client.post("/api/graph/node", json={
            "definitionId": "remotion-node",
            "params": {},
        })

        resp = client.get("/api/graph/export")
        assert resp.status_code == 200
        node = resp.json()["nodes"][0]
        assert node["type"] == "remotionNode"
        assert node["data"]["definitionId"] == "remotion-node"

    def test_video_edit_runtime_params_persist(self, client):
        """The dedicated editor's hidden clip state must survive graph reloads."""
        params = {
            "clips": [{
                "id": "c1",
                "start": 0,
                "duration": 3.0,
                "sourceIn": 0,
                "sourceOut": 3.0,
                "volume": 1,
                "mute": False,
            }],
            "sourceDuration": 3.0,
            "sourceFps": 24.0,
            "sourceIsVfr": False,
        }
        create = client.post(
            "/api/graph/node",
            json={"definitionId": "video-edit", "params": params},
        )
        assert create.status_code == 200, create.text

        update = client.put(
            "/api/graph/node/n1",
            json={"params": {**params, "sourceDuration": 4.0}},
        )
        assert update.status_code == 200, update.text

        exported = client.get("/api/graph/export").json()["nodes"][0]
        assert exported["data"]["params"]["clips"] == params["clips"]
        assert exported["data"]["params"]["sourceDuration"] == 4.0

    def test_remotion_manifest_persists(self, client):
        """The exact structured manifest must be accepted by create and update."""
        manifest = {
            "graph": {"nodes": [], "edges": []},
            "timeline": [{
                "id": "title",
                "sourceNodeId": "text-source",
                "componentType": "Text",
                "time": {"startFrame": 0, "durationInFrames": 60},
                "spatial": {
                    "x": 0,
                    "y": 0,
                    "z": 0,
                    "scale": [1, 1, 1],
                    "rotation": [0, 0, 0],
                },
                "keyframes": {},
                "props": {"text": "Nebula export"},
            }],
        }
        create = client.post(
            "/api/graph/node",
            json={"definitionId": "remotion-node", "params": {"manifest": manifest}},
        )
        assert create.status_code == 200, create.text

        updated_manifest = {**manifest, "timeline": []}
        update = client.put(
            "/api/graph/node/n1",
            json={"params": {"manifest": updated_manifest}},
        )
        assert update.status_code == 200, update.text

        exported = client.get("/api/graph/export").json()["nodes"][0]
        assert exported["data"]["params"]["manifest"] == updated_manifest

    def test_connect_nodes(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "nano-banana", "params": {}})
        resp = client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "text",
            "target": "n2", "targetHandle": "prompt",
        })
        assert resp.status_code == 200
        assert "n1:text" in resp.json()["connection"]

    def test_connect_unknown_node_400(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        resp = client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "out",
            "target": "n99", "targetHandle": "in",
        })
        assert resp.status_code == 400

    def test_connect_invalid_source_handle_400(self, client):
        """Real definitions: reject connect calls whose sourceHandle isn't in
        the source node's outputPorts. Prevents the React Flow render-storm
        bug where invalid edges warn on every re-render and freeze the panel.

        text-input's only output port is "text"; "value" is a param KEY, not
        an output. An agent that wires `n1:value -> n2:prompt` should get 400
        with a message listing the valid port ids."""
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "gpt-image-2-generate", "params": {}})
        resp = client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "value",
            "target": "n2", "targetHandle": "prompt",
        })
        assert resp.status_code == 400
        msg = resp.json()["detail"]
        assert "value" in msg
        assert "outputPorts" in msg
        # Valid ports should be listed so the agent can retry.
        assert "text" in msg

    def test_connect_invalid_target_handle_400(self, client):
        """Same check for the target side — targetHandle must exist in the
        target node's inputPorts."""
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "gpt-image-2-generate", "params": {}})
        resp = client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "text",
            "target": "n2", "targetHandle": "nonexistent_port",
        })
        assert resp.status_code == 400
        assert "nonexistent_port" in resp.json()["detail"]
        assert "inputPorts" in resp.json()["detail"]

    def test_connect_valid_real_handles_200(self, client):
        """Happy path with real definitions: text-input:text → gpt-image-2:prompt."""
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "gpt-image-2-generate", "params": {}})
        resp = client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "text",
            "target": "n2", "targetHandle": "prompt",
        })
        assert resp.status_code == 200

    def test_node_and_connect_invalid_handle_rolls_back_new_node(self, client):
        """node-and-connect creates the new node FIRST, then connects. If the
        handle is invalid, the new node should NOT survive — otherwise the
        endpoint leaves a dangling node the caller didn't ask for standalone."""
        # Create an anchor node to connect TO.
        client.post("/api/graph/node", json={"definitionId": "gpt-image-2-generate", "params": {}})
        # Try to add a text-input and wire its (nonexistent) "value" port.
        resp = client.post("/api/graph/node-and-connect", json={
            "definitionId": "text-input",
            "params": {},
            "connect": {
                "source": "",  # filled in as newNodeIs=source
                "sourceHandle": "value",  # INVALID — text-input has no "value" output
                "target": "n1",
                "targetHandle": "prompt",
                "newNodeIs": "source",
            },
        })
        assert resp.status_code == 400
        # Graph should still only have the anchor node — the new text-input
        # must have been rolled back.
        graph = client.get("/api/graph").json()
        defs = [n["definitionId"] for n in graph["nodes"]]
        assert "text-input" not in defs
        assert "gpt-image-2-generate" in defs
        assert len(graph["nodes"]) == 1

    def test_update_node_params(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {"value": "a"}})
        resp = client.put("/api/graph/node/n1", json={"params": {"value": "b"}})
        assert resp.status_code == 200
        graph = client.get("/api/graph").json()
        n1 = next(n for n in graph["nodes"] if n["id"] == "n1")
        assert n1["params"]["value"] == "b"

    def test_create_refuses_a_node_type_that_isnt_one(self, client):
        """`nebula create` used to store a node of any type it was given."""
        resp = client.post("/api/graph/node", json={"definitionId": "node-a", "params": {}})
        assert resp.status_code == 400
        assert resp.json()["detail"].startswith("unknown node definition node-a")
        assert client.get("/api/graph").json()["nodes"] == []

    def test_update_unknown_node_404(self, client):
        resp = client.put("/api/graph/node/n99", json={"params": {"x": 1}})
        assert resp.status_code == 404

    def test_update_layout_persists_all_positions_atomically(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "preview", "params": {}})

        failed = client.put("/api/graph/layout", json={"positions": {
            "n1": {"x": 100, "y": 200},
            "n99": {"x": 300, "y": 400},
        }})
        assert failed.status_code == 404
        graph = client.get("/api/graph").json()
        n1 = next(node for node in graph["nodes"] if node["id"] == "n1")
        assert "position" not in n1

        updated = client.put("/api/graph/layout", json={"positions": {
            "n1": {"x": 100, "y": 200},
            "n2": {"x": 300, "y": 400},
        }})
        assert updated.status_code == 200
        assert updated.json() == {"status": "updated", "count": 2}
        graph = client.get("/api/graph").json()
        positions = {node["id"]: node["position"] for node in graph["nodes"]}
        assert positions == {
            "n1": {"x": 100.0, "y": 200.0},
            "n2": {"x": 300.0, "y": 400.0},
        }

    @pytest.mark.parametrize("position", [
        {"x": "nan", "y": 1},
        {"x": 1},
        "not-an-object",
    ])
    def test_update_layout_rejects_malformed_positions(self, client, position):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        resp = client.put("/api/graph/layout", json={"positions": {"n1": position}})
        assert resp.status_code == 400

    def test_get_graph(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        client.post("/api/graph/node", json={"definitionId": "nano-banana", "params": {}})
        client.post("/api/graph/connect", json={
            "source": "n1", "sourceHandle": "text",
            "target": "n2", "targetHandle": "prompt",
        })
        resp = client.get("/api/graph")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data["nodes"]) == 2
        assert len(data["edges"]) == 1

    def test_clear_graph(self, client):
        client.post("/api/graph/node", json={"definitionId": "text-input", "params": {}})
        # A project with nodes needs an explicit force, from any caller (D3).
        refused = client.delete("/api/graph")
        assert refused.status_code == 409
        assert "nebula project new" in refused.json()["detail"] and "--force" in refused.json()["detail"]
        assert len(client.get("/api/graph").json()["nodes"]) == 1
        resp = client.delete("/api/graph?force=true")
        assert resp.status_code == 200
        graph = client.get("/api/graph").json()
        assert len(graph["nodes"]) == 0

    def test_clear_graph_requires_exact_provider_recovery_resolution(self, client):
        import main as main_module

        main_module.provider_recovery_store.set(
            run_id="run-clear",
            node_id="node-clear",
            resume_operation_id="operation-clear",
            existing_world_id=None,
        )
        assert main_module.provider_recovery_store.list()

        resp = client.delete("/api/graph?force=true")

        assert resp.status_code == 409
        assert main_module.provider_recovery_store.list()
        assert client.delete(
            "/api/provider-recoveries/run-clear/node-clear"
            "?resume_operation_id=operation-clear"
        ).status_code == 200
        assert client.delete("/api/graph?force=true").status_code == 200
        assert client.get("/api/graph/export").json()["providerRecoveries"] == []

    def test_delete_provider_recovery_removes_only_exact_record(self, client):
        import main as main_module

        for run_id, node_id in (("run-one", "node-a"), ("run-one", "node-b")):
            main_module.provider_recovery_store.set(
                run_id=run_id,
                node_id=node_id,
                resume_operation_id=f"operation-{node_id}",
                existing_world_id=None,
            )

        resp = client.delete(
            "/api/provider-recoveries/run-one/node-a"
            "?resume_operation_id=operation-node-a"
        )

        assert resp.status_code == 200
        assert resp.json() == {
            "status": "deleted",
            "runId": "run-one",
            "nodeId": "node-a",
            "removed": True,
        }
        assert main_module.provider_recovery_store.list() == [
            {
                "runId": "run-one",
                "nodeId": "node-b",
                "resumeOperationId": "operation-node-b",
                "existingWorldId": None,
            }
        ]
        # An exact retry is idempotent, but a caller still has to prove which
        # provider identity it intended to forget.
        retry = client.delete(
            "/api/provider-recoveries/run-one/node-a"
            "?resume_operation_id=operation-node-a"
        )
        assert retry.status_code == 200
        assert retry.json()["removed"] is False
        assert client.delete(
            "/api/provider-recoveries/run-one/node-b"
            "?resume_operation_id=operation-node-b"
        ).status_code == 200


class TestParamCoercion:
    """CLI sends every --param k=v as a string; coerce to declared types.

    Regression test for a real bug: Meshy rejected graphs because
    should_remesh="true" arrived at the provider API instead of
    should_remesh=True.
    """

    def test_string_true_coerces_to_bool(self, client):
        resp = client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {"should_remesh": "true", "should_texture": "false"},
        })
        assert resp.status_code == 200
        node = resp.json()
        assert node["params"]["should_remesh"] is True
        assert node["params"]["should_texture"] is False

    def test_string_integer_coerces_to_int(self, client):
        resp = client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {"target_polycount": "30000"},
        })
        assert resp.status_code == 200
        assert resp.json()["params"]["target_polycount"] == 30000
        assert isinstance(resp.json()["params"]["target_polycount"], int)

    def test_a_blank_optional_seed_is_kept(self, client):
        # The blank integer seed means "Random"; it is not malformed numeric input.
        resp = client.post(
            "/api/graph/node",
            json={
                "definitionId": "runway-video",
                "params": {"seed": ""},
                "position": {"x": 120, "y": 80},
            },
        )

        assert resp.status_code == 200
        assert resp.json()["definitionId"] == "runway-video"
        assert resp.json()["params"]["seed"] == ""

    def test_required_numeric_param_still_rejects_blank_string(self, client):
        resp = client.post(
            "/api/graph/node",
            json={
                "definitionId": "claude-chat",
                "params": {"max_tokens": ""},
            },
        )

        assert resp.status_code == 400
        assert "max_tokens" in resp.json()["detail"]

    def test_enum_and_string_pass_through(self, client):
        resp = client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {"pose_mode": "t-pose", "topology": "quad"},
        })
        assert resp.status_code == 200
        assert resp.json()["params"]["pose_mode"] == "t-pose"

    def test_native_bool_passes_through(self, client):
        """Frontend Inspector sends typed values; don't mangle them."""
        resp = client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {"should_remesh": True, "target_polycount": 50000},
        })
        assert resp.status_code == 200
        node = resp.json()
        assert node["params"]["should_remesh"] is True
        assert node["params"]["target_polycount"] == 50000

    def test_invalid_bool_returns_400(self, client):
        resp = client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {"should_remesh": "maybe"},
        })
        assert resp.status_code == 400
        assert "should_remesh" in resp.json()["detail"]

    def test_update_coerces_params(self, client):
        client.post("/api/graph/node", json={
            "definitionId": "meshy-multi-image-to-3d",
            "params": {},
        })
        resp = client.put("/api/graph/node/n1", json={
            "params": {"should_remesh": "true", "target_polycount": "45000"},
        })
        assert resp.status_code == 200
        node = resp.json()
        assert node["params"]["should_remesh"] is True
        assert node["params"]["target_polycount"] == 45000


class TestRemovedDaedalusGuard:
    """Daedalus once had a §1.5 guard: with its X-Daedalus-Caller header, a
    populated node could not be re-run or retuned in place. Daedalus was
    removed on 2026-10-13, so the header now means nothing and a populated
    node can be re-run or retuned like any other."""

    HEADERS = {"X-Daedalus-Caller": "1"}

    def _populate(self, client, definition_id: str, port: str, node_id: str = "n1"):
        client.post("/api/graph/node", json={"definitionId": definition_id, "params": {}})
        from main import cli_graph
        cli_graph.nodes[node_id]["outputs"] = {port: {"type": "Any", "value": "stale"}}

    def test_run_on_populated_node_is_not_blocked_by_the_old_header(self, client):
        self._populate(client, "text-input", "text")
        resp = client.post("/api/graph/run", json={"targetNodeId": "n1"}, headers=self.HEADERS)
        assert resp.status_code == 200

    def test_set_on_populated_node_is_not_blocked_by_the_old_header(self, client):
        self._populate(client, "meshy-multi-image-to-3d", "mesh")
        resp = client.put("/api/graph/node/n1", json={"params": {"target_polycount": 60000}},
                          headers=self.HEADERS)
        assert resp.status_code == 200


class TestOutputsRestore:
    """POST /api/outputs/restore accepts a zip bundle exported by the frontend
    Save action, extracts assets to a fresh output/<timestamp>/restored-<id>/
    dir, and returns a mapping so the frontend can rewrite URLs in the loaded
    graph JSON. The whole point: a .nebula.zip is portable — open it on any
    machine and the images come back."""

    def _valid_graph(self) -> dict:
        return {
            "version": 3,
            "name": "Restored graph",
            "createdAt": "2026-09-03T00:00:00.000Z",
            "nodes": [],
            "edges": [],
        }

    def _make_zip(self, files: dict[str, bytes]) -> bytes:
        return self._make_zip_entries(list(files.items()))

    def _make_zip_entries(
        self,
        entries: list[tuple[str, bytes]],
        *,
        compression: int | None = None,
        include_graph: bool = True,
    ) -> bytes:
        import io, zipfile
        if include_graph and not any(name == "graph.json" for name, _data in entries):
            entries = [
                ("graph.json", json.dumps(self._valid_graph()).encode("utf-8")),
                *entries,
            ]
        buf = io.BytesIO()
        with zipfile.ZipFile(
            buf,
            "w",
            zipfile.ZIP_DEFLATED if compression is None else compression,
        ) as zf:
            for name, data in entries:
                zf.writestr(name, data)
        return buf.getvalue()

    def _use_isolated_output_root(self, monkeypatch, tmp_path):
        import main as main_module

        monkeypatch.setattr(main_module, "OUTPUT_ROOT", tmp_path)
        return main_module

    def test_restore_writes_files_and_returns_mapping(self, client):
        """Upload a zip with two asset files, confirm both are extracted and
        the mapping points at URLs the frontend can use verbatim."""
        zip_bytes = self._make_zip({
            "assets/2026-04-24_22-10-51/n20_final.png": b"\x89PNG\r\n\x1a\nFAKE",
            "assets/2026-04-24_22-11-02/n21_final.png": b"\x89PNG\r\n\x1a\nFAKE2",
        })
        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert "urlMapping" in data
        assert data["graph"] == self._valid_graph()
        mapping = data["urlMapping"]
        # Each original asset path maps to a new served URL
        assert "2026-04-24_22-10-51/n20_final.png" in mapping
        assert "2026-04-24_22-11-02/n21_final.png" in mapping
        # URLs are under /api/outputs/ so the frontend can use them directly
        for new_url in mapping.values():
            assert new_url.startswith("/api/outputs/")

    def test_restore_files_are_actually_served(self, client, tmp_path):
        """End-to-end: after restore, GET the returned URL returns the bytes."""
        original_bytes = b"\x89PNG\r\n\x1a\nRESTORED_PIXEL_DATA"
        zip_bytes = self._make_zip({
            "assets/demo/sample.png": original_bytes,
        })
        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )
        assert resp.status_code == 200
        new_url = resp.json()["urlMapping"]["demo/sample.png"]
        # Fetch via the served URL — should return original bytes unchanged
        fetch = client.get(new_url)
        assert fetch.status_code == 200
        assert fetch.content == original_bytes

    @pytest.mark.parametrize("where", ["position", "viewport"])
    @pytest.mark.parametrize("token", ["1" + "0" * 400, "9" * 4301], ids=["10**400", "4301-digits"])
    def test_restore_refuses_an_int_past_float_range(self, client, where, token):
        """graph.json in a bundle is client JSON parsed outside Request.json().
        float(10**400) raised OverflowError there: a 500 (2026-10-20)."""
        graph = self._valid_graph()
        if where == "position":
            graph["nodes"] = [{"id": "n1", "type": "text-input", "position": {"x": 0, "y": 0},
                               "data": {"label": "Text", "definitionId": "text-input", "params": {}, "outputs": {}}}]
            raw = json.dumps(graph).replace('"x": 0', f'"x": {token}', 1)
        else:
            graph["viewport"] = {"x": 0, "y": 0, "zoom": 1}
            raw = json.dumps(graph).replace('"x": 0', f'"x": {token}', 1)
        assert token in raw
        zip_bytes = self._make_zip_entries([("graph.json", raw.encode("utf-8"))])
        resp = TestClient(client.app, raise_server_exceptions=False).post(
            "/api/outputs/restore", content=zip_bytes, headers={"content-type": "application/zip"},
        )
        assert resp.status_code == 400, resp.text
        detail = resp.json()["detail"]
        assert detail.startswith("Invalid graph.json:") and "1.8e308" in detail and len(detail) < 200

    def test_restore_rejects_non_zip_body(self, client):
        resp = client.post(
            "/api/outputs/restore",
            content=b"not a zip",
            headers={"content-type": "application/zip"},
        )
        assert resp.status_code == 400

    @pytest.mark.parametrize(
        "content_type",
        ["text/plain", "application/x-zip-compressed", "application/zip; charset=binary"],
    )
    def test_restore_rejects_unapproved_media_type_before_reading_or_writing(
        self, client, tmp_path, monkeypatch, content_type
    ):
        from unittest.mock import AsyncMock

        import main as main_module

        self._use_isolated_output_root(monkeypatch, tmp_path)
        spool = AsyncMock(side_effect=AssertionError("request body was read"))
        monkeypatch.setattr(main_module, "_spool_restore_request", spool)

        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip({"assets/demo.spz": b"asset"}),
            headers={"content-type": content_type},
        )

        assert response.status_code == 415
        spool.assert_not_awaited()
        assert list(tmp_path.rglob("*")) == []

    @pytest.mark.parametrize(
        "origin",
        [
            "https://attacker.example",
            "http://localhost.attacker.example:5173",
            "null",
            "http://127.0.0.1:5173/",
        ],
    )
    def test_restore_rejects_hostile_origin_before_reading_or_writing(
        self, client, tmp_path, monkeypatch, origin
    ):
        from unittest.mock import AsyncMock

        import main as main_module

        self._use_isolated_output_root(monkeypatch, tmp_path)
        spool = AsyncMock(side_effect=AssertionError("request body was read"))
        monkeypatch.setattr(main_module, "_spool_restore_request", spool)

        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip({"assets/demo.spz": b"asset"}),
            headers={
                "content-type": "application/zip",
                "origin": origin,
            },
        )

        assert response.status_code == 403
        spool.assert_not_awaited()
        assert list(tmp_path.rglob("*")) == []

    def test_restore_accepts_local_browser_origin(self, client):
        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip({"assets/local.spz": b"asset"}),
            headers={
                "content-type": "application/zip",
                "origin": "http://127.0.0.1:5173",
            },
        )

        assert response.status_code == 200
        assert "local.spz" in response.json()["urlMapping"]

    def test_restore_rejects_path_traversal(self, client):
        """A zip with ../ in its paths must not escape OUTPUT_ROOT."""
        zip_bytes = self._make_zip({
            "assets/../../escape.png": b"evil",
            "../escape2.png": b"evil",
        })
        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )
        assert resp.status_code == 400

    @pytest.mark.parametrize(
        "entries",
        [
            [("assets/%41.spz", b"one"), ("assets/A.spz", b"two")],
            [("assets/caf%C3%A9.spz", b"one"), ("assets/café.spz", b"two")],
            [("assets/É.spz", b"one"), ("assets/é.spz", b"two")],
            [("assets/%C3%89.spz", b"one"), ("assets/%C3%A9.spz", b"two")],
            [("assets/Ａ.spz", b"one"), ("assets/A.spz", b"two")],
            [("assets/straße.spz", b"one"), ("assets/STRASSE.spz", b"two")],
        ],
    )
    def test_restore_rejects_percent_and_unicode_alias_collisions_before_extract(
        self, client, tmp_path, monkeypatch, entries
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip_entries(entries, compression=zipfile.ZIP_STORED),
            headers={"content-type": "application/zip"},
        )

        assert response.status_code == 400
        assert "collid" in response.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    @pytest.mark.parametrize(
        "unsafe_name",
        [
            "assets/%2e%2e/escape.spz",
            "assets/%252e%252e/escape.spz",
            "assets/%25252e%25252e/escape.spz",
            "assets/bad%2fname.spz",
            "assets/bad%255cname.spz",
            "assets/bad?.spz",
            "assets/bad#.spz",
            "assets/bad%23.spz",
            "assets/control%0A.spz",
            "assets/NUL.spz",
            "assets/__proto__/asset.spz",
            "assets/constructor/asset.spz",
            # More nested encoding than the shared browser/backend policy
            # permits must fail closed while a '%' alias remains.
            "assets/%25252525252e%25252525252e/escape.spz",
        ],
    )
    def test_restore_rejects_nested_encoded_and_nonportable_components(
        self, client, tmp_path, monkeypatch, unsafe_name
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip_entries(
                [(unsafe_name, b"unsafe")], compression=zipfile.ZIP_STORED
            ),
            headers={"content-type": "application/zip"},
        )

        assert response.status_code == 400
        assert list(tmp_path.rglob("*")) == []

    @pytest.mark.parametrize(
        "archive_name",
        ["assets/caf%C3%A9%20world.spz", "assets/café world.spz"],
    )
    def test_restore_unicode_path_round_trips_to_canonical_mapping(
        self, client, tmp_path, monkeypatch, archive_name
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        response = client.post(
            "/api/outputs/restore",
            content=self._make_zip_entries(
                [(archive_name, b"unicode-world")],
                compression=zipfile.ZIP_STORED,
            ),
            headers={"content-type": "application/zip"},
        )

        assert response.status_code == 200
        mapping = response.json()["urlMapping"]
        assert list(mapping) == ["caf%C3%A9%20world.spz"]
        restored = client.get(mapping["caf%C3%A9%20world.spz"])
        assert restored.status_code == 200
        assert restored.content == b"unicode-world"

    def test_restore_world_bundle_is_chunked_and_preserves_nested_assets(
        self, client, tmp_path, monkeypatch
    ):
        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        monkeypatch.setattr(main_module, "RESTORE_COPY_CHUNK_BYTES", 7)
        files = {
            "assets/run/world/preview-100k.spz": b"spz-preview-" * 11,
            "assets/run/world/full-res.spz": b"spz-full-" * 13,
            "assets/run/world/panorama.png": b"\x89PNG\r\n\x1a\nworld-panorama",
            "assets/run/world/collider.glb": b"glTF" + b"\0" * 32,
        }

        resp = client.post(
            "/api/outputs/restore",
            content=self._make_zip(files),
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 200
        mapping = resp.json()["urlMapping"]
        assert set(mapping) == {name[len("assets/") :] for name in files}
        for name, expected in files.items():
            restored = client.get(mapping[name[len("assets/") :]])
            assert restored.status_code == 200
            assert restored.content == expected

    def test_restore_rejects_compressed_request_over_cap_without_artifacts(
        self, client, tmp_path, monkeypatch
    ):
        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        zip_bytes = self._make_zip({"assets/a.spz": b"safe-data"})
        monkeypatch.setattr(
            main_module, "RESTORE_MAX_COMPRESSED_BYTES", len(zip_bytes) - 1
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 413
        assert list(tmp_path.rglob("*")) == []

    def test_restore_rejects_oversized_uncompressed_member_without_artifacts(
        self, client, tmp_path, monkeypatch
    ):
        import zipfile

        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        monkeypatch.setattr(main_module, "RESTORE_MAX_MEMBER_BYTES", 256)
        zip_bytes = self._make_zip_entries(
            [("assets/world.spz", b"x" * 257)], compression=zipfile.ZIP_STORED
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 413
        assert list(tmp_path.rglob("*")) == []

    def test_restore_rejects_compression_bomb_without_artifacts(
        self, client, tmp_path, monkeypatch
    ):
        self._use_isolated_output_root(monkeypatch, tmp_path)
        zip_bytes = self._make_zip({"assets/bomb.bin": b"\0" * (2 * 1024 * 1024)})

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 413
        assert "compression ratio" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_rejects_too_many_members_without_artifacts(
        self, client, tmp_path, monkeypatch
    ):
        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        monkeypatch.setattr(main_module, "RESTORE_MAX_MEMBERS", 2)
        zip_bytes = self._make_zip(
            {
                "graph.json": b"{}",
                "assets/one.spz": b"one",
                "assets/two.spz": b"two",
            }
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 413
        assert "too many" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_corrupt_late_member_removes_partial_tree(
        self, client, tmp_path, monkeypatch
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        second_payload = b"SECOND_PAYLOAD_UNIQUE"
        zip_bytes = bytearray(
            self._make_zip_entries(
                [
                    ("assets/first.spz", b"FIRST_PAYLOAD"),
                    ("assets/second.spz", second_payload),
                ],
                compression=zipfile.ZIP_STORED,
            )
        )
        payload_offset = zip_bytes.find(second_payload)
        assert payload_offset >= 0
        zip_bytes[payload_offset] ^= 0xFF

        resp = client.post(
            "/api/outputs/restore",
            content=bytes(zip_bytes),
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 400
        assert list(tmp_path.rglob("*")) == []

    @pytest.mark.parametrize(
        "entries",
        [
            [("assets/World.spz", b"one"), ("assets/world.spz", b"two")],
            [("assets/tree", b"file"), ("assets/tree/child.spz", b"child")],
        ],
    )
    def test_restore_rejects_duplicate_and_file_directory_collisions(
        self, client, tmp_path, monkeypatch, entries
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        zip_bytes = self._make_zip_entries(entries, compression=zipfile.ZIP_STORED)

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 400
        assert "collision" in resp.json()["detail"] or "colliding" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_rejects_zip_symlink_without_artifacts(
        self, client, tmp_path, monkeypatch
    ):
        import io
        import stat
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:
            member = zipfile.ZipInfo("assets/link.spz")
            member.create_system = 3
            member.external_attr = (stat.S_IFLNK | 0o777) << 16
            archive.writestr(member, "../../outside")

        resp = client.post(
            "/api/outputs/restore",
            content=buffer.getvalue(),
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 400
        assert "symlink" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_requires_graph_json_before_extracting_assets(
        self, client, tmp_path, monkeypatch
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        zip_bytes = self._make_zip_entries(
            [("assets/world.spz", b"provider-asset")],
            compression=zipfile.ZIP_STORED,
            include_graph=False,
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 400
        assert "missing graph.json" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_rejects_oversized_graph_before_extracting_assets(
        self, client, tmp_path, monkeypatch
    ):
        import zipfile

        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        monkeypatch.setattr(main_module, "RESTORE_MAX_GRAPH_BYTES", 64)
        graph_bytes = json.dumps(self._valid_graph()).encode("utf-8")
        assert len(graph_bytes) > 64
        zip_bytes = self._make_zip_entries(
            [
                ("graph.json", graph_bytes),
                ("assets/world.spz", b"provider-asset"),
            ],
            compression=zipfile.ZIP_STORED,
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 413
        assert "graph.json is too large" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []

    def test_restore_opens_a_bundle_whose_graph_is_over_the_save_limit(
        self, client, tmp_path, monkeypatch
    ):
        # (Justin, 2026-10-24): "Bundles work like plain files: Load
        # graph opens a bundle whose graph is over 16 MiB as a new project, up
        # to the bundle limit". The restore returns the graph; the import that
        # follows decides about the save limit, as for a plain .nebula.
        import zipfile

        main_module = self._use_isolated_output_root(monkeypatch, tmp_path)
        graph = self._valid_graph()
        value = "x" * (16 * 1024 * 1024 + 1)
        graph["nodes"] = [{"id": "n1", "type": "text-input", "position": {"x": 0, "y": 0},
                           "data": {"label": "Text", "definitionId": "text-input",
                                    "params": {"value": value}, "outputs": {}}}]
        zip_bytes = self._make_zip_entries(
            [("graph.json", json.dumps(graph).encode("utf-8")), ("assets/world.spz", b"provider-asset")],
            compression=zipfile.ZIP_STORED,
        )

        resp = client.post("/api/outputs/restore", content=zip_bytes,
                           headers={"content-type": "application/zip"})

        assert resp.status_code == 200, resp.text[:300]
        body = resp.json()
        assert body["graph"]["nodes"][0]["data"]["params"]["value"] == value
        assert "world.spz" in body["urlMapping"]
        # The bundle's graph limit is the bundle's own ceiling (the frontend's
        # GRAPH_BUNDLE_MAX_IMPORT_BYTES), the size a plain .nebula opens up to.
        assert main_module.RESTORE_MAX_GRAPH_BYTES == 528 * 1024 * 1024

    def test_restore_rejects_malformed_node_shape_before_extracting_assets(
        self, client, tmp_path, monkeypatch
    ):
        import zipfile

        self._use_isolated_output_root(monkeypatch, tmp_path)
        malformed_graph = {
            **self._valid_graph(),
            "nodes": [
                {
                    "id": "broken-node",
                    "type": "model-node",
                    "position": {"x": 0, "y": 0},
                    # data is deliberately absent: the old browser-only
                    # envelope check accepted this, then threw after restore.
                }
            ],
        }
        zip_bytes = self._make_zip_entries(
            [
                ("graph.json", json.dumps(malformed_graph).encode("utf-8")),
                ("assets/would-be-orphan.spz", b"provider-asset"),
            ],
            compression=zipfile.ZIP_STORED,
        )

        resp = client.post(
            "/api/outputs/restore",
            content=zip_bytes,
            headers={"content-type": "application/zip"},
        )

        assert resp.status_code == 400
        assert "data must be an object" in resp.json()["detail"]
        assert list(tmp_path.rglob("*")) == []


class TestOutputsArchive:
    """POST /api/outputs/archive moves timestamped output/<YYYY-MM-DD_*>
    directories older than N days into output/.archive/. Explicit-only: the
    backend never auto-runs this. Users who want disk savings call it via
    Settings UI or curl, and they can always recover by moving the archived
    dirs back (nothing is deleted)."""

    def _setup_output_dirs(self, client):
        """Create two timestamped output dirs: one old, one recent."""
        import sys, time, os
        from pathlib import Path
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from services.output import OUTPUT_ROOT

        old_dir = OUTPUT_ROOT / "2024-01-01_00-00-00"
        old_dir.mkdir(parents=True, exist_ok=True)
        (old_dir / "n1_final.png").write_bytes(b"old")
        # Back-date the mtime so the "older than N days" filter catches it.
        long_ago = time.time() - 60 * 60 * 24 * 100  # 100 days
        os.utime(old_dir, (long_ago, long_ago))

        recent_dir = OUTPUT_ROOT / "2026-04-24_12-00-00"
        recent_dir.mkdir(parents=True, exist_ok=True)
        (recent_dir / "n2_final.png").write_bytes(b"recent")

        return OUTPUT_ROOT, old_dir, recent_dir

    def test_archive_moves_old_dirs(self, client):
        OUTPUT_ROOT, old_dir, recent_dir = self._setup_output_dirs(client)
        resp = client.post("/api/outputs/archive?older_than_days=30")
        assert resp.status_code == 200
        data = resp.json()
        # Old dir moved, recent dir untouched.
        assert not old_dir.exists()
        assert recent_dir.exists()
        # Archived into output/.archive/
        archived = OUTPUT_ROOT / ".archive" / "2024-01-01_00-00-00"
        assert archived.exists()
        assert (archived / "n1_final.png").read_bytes() == b"old"
        assert data["archived"] == ["2024-01-01_00-00-00"]

    def test_archive_never_auto_runs(self, client):
        """Sanity: hitting the healthcheck or any read endpoint must not
        trigger archiving. Cleanup is explicit-only."""
        OUTPUT_ROOT, old_dir, _ = self._setup_output_dirs(client)
        # Random reads
        client.get("/api/nodes")
        client.get("/api/graph")
        assert old_dir.exists(), "archive must never run automatically"

    def test_archive_skips_special_dirs(self, client):
        """chat-uploads, .archive, and anything not matching YYYY-MM-DD_ must
        be left alone regardless of age."""
        import sys, time, os
        from pathlib import Path
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from services.output import OUTPUT_ROOT

        chat_uploads = OUTPUT_ROOT / "chat-uploads"
        chat_uploads.mkdir(parents=True, exist_ok=True)
        long_ago = time.time() - 60 * 60 * 24 * 365  # 1 year
        os.utime(chat_uploads, (long_ago, long_ago))

        resp = client.post("/api/outputs/archive?older_than_days=30")
        assert resp.status_code == 200
        assert chat_uploads.exists(), "chat-uploads must never be archived"
        assert "chat-uploads" not in resp.json()["archived"]


class TestOpenAIApiBillingDoesNotBlock:
    """OpenAI-direct image nodes should not be blocked by a separate billing
    acknowledgement. Normal graph validation still applies."""

    def test_execute_reaches_normal_validation_without_billing_ack(self, client):
        resp = client.post("/api/execute", json={
            "nodes": [
                {"id": "n1", "definitionId": "gpt-image-2-generate", "params": {}, "outputs": {}},
            ],
            "edges": [],
        })

        assert resp.status_code == 200
        assert resp.json()["status"] == "validation_error"


class TestProviderCapabilityValidationResponse:
    @staticmethod
    def _omni_extension_graph():
        return {
            "nodes": [
                {
                    "id": "prompt",
                    "definitionId": "text-input",
                    "params": {"value": "Continue the same clip with a second scene."},
                    "outputs": {},
                },
                {
                    "id": "previous",
                    "definitionId": "text-input",
                    "params": {"value": "v1_previous"},
                    "outputs": {},
                },
                {
                    "id": "omni",
                    "definitionId": "gemini-omni-flash",
                    "params": {},
                    "outputs": {},
                },
            ],
            "edges": [
                {
                    "id": "prompt-edge",
                    "source": "prompt",
                    "sourceHandle": "text",
                    "target": "omni",
                    "targetHandle": "prompt",
                },
                {
                    "id": "previous-edge",
                    "source": "previous",
                    "sourceHandle": "text",
                    "target": "omni",
                    "targetHandle": "previous_interaction_id",
                },
            ],
        }

    @staticmethod
    def _capability_message(body):
        return next(
            error["message"]
            for error in body["errors"]
            if error["nodeId"] == "omni" and error["portId"] == "prompt"
        )

    def test_create_and_canvas_execution_routes_return_same_capability_error(self, client):
        from services.provider_capabilities import GEMINI_OMNI_EXTENSION_ERROR

        graph = self._omni_extension_graph()
        create_response = client.post("/api/execute", json=graph)
        canvas_response = client.post(
            "/api/execute-node",
            json={**graph, "targetNodeId": "omni"},
        )

        assert create_response.status_code == 200
        assert canvas_response.status_code == 200
        assert create_response.json()["status"] == "validation_error"
        assert canvas_response.json()["status"] == "validation_error"
        assert self._capability_message(create_response.json()) == GEMINI_OMNI_EXTENSION_ERROR
        assert self._capability_message(canvas_response.json()) == GEMINI_OMNI_EXTENSION_ERROR

    def test_validation_websocket_event_echoes_request_run_id(self, client):
        graph = {**self._omni_extension_graph(), "runId": "run-validation-123"}

        with client.websocket_connect("/ws") as websocket:
            initial = websocket.receive_json()
            pins = websocket.receive_json()  # the active project's pins follow graphSync
            notes = websocket.receive_json()  # then its Updates
            response = client.post("/api/execute", json=graph)
            event = websocket.receive_json()

        assert initial["type"] == "graphSync"
        assert "executionStatuses" in initial
        assert pins["type"] == "canvasPins"
        assert notes["type"] == "agentNotes"
        assert response.status_code == 200
        assert response.json()["status"] == "validation_error"
        assert event["type"] == "validationError"
        assert event["runId"] == "run-validation-123"

    def test_event_serializer_inherits_task_local_run_id(self):
        from main import _event_to_camel
        from models.events import QueuedEvent, execution_run_id

        token = execution_run_id.set("run-context-123")
        try:
            event = _event_to_camel(QueuedEvent(node_id="n1"))
        finally:
            execution_run_id.reset(token)

        assert event == {
            "runId": "run-context-123",
            "type": "queued",
            "nodeId": "n1",
        }


@pytest.mark.usefixtures("person")
class TestChatAgentDispatch:
    """WebSocket /ws/chat accepts an 'agent' field and routes to the right runner."""

    @pytest.mark.parametrize("proof", [{}, {"personToken": "x" * 43}, {"personToken": None},
                                       {"commonsToken": "wrong"}])
    @pytest.mark.parametrize("agent", ["claude", "codex"])
    def test_only_the_person_starts_a_chat(self, client, monkeypatch, proof, agent):
        """Without this launch's person token a send starts nothing: no runner,
        no workspace, no minted agent token, so no fresh chat budget."""
        import main
        from commons import actors
        from services.chat_session import AGENT_RUNNERS

        calls, minted = [], []

        async def runner(*args, **kwargs):
            calls.append(kwargs)
            yield {"type": "done"}

        monkeypatch.setitem(AGENT_RUNNERS, agent, runner)
        monkeypatch.setattr(actors.agent_registry, "mint", lambda *a, **k: minted.append(k) or "t")
        acquire = []
        monkeypatch.setattr(main.workspace_sessions, "acquire", lambda *a, **k: acquire.append(a))
        with client.websocket_connect("/ws/chat", headers=FORGED_ORIGIN) as ws:
            for _ in range(2):
                ws.send_json({"type": "send", "message": "hi", "agent": agent, **proof})
                error, done = ws.receive_json(), ws.receive_json()
                assert error["type"] == "error" and error["code"] == "person_required"
                assert done["type"] == "done"
        # No minted token means no chat:<id> budget can exist for these sends.
        assert calls == [] and minted == [] and acquire == []

    def test_an_agent_marked_socket_cannot_start_a_chat_even_with_the_token(self, client, monkeypatch):
        from services.chat_session import AGENT_RUNNERS

        calls = []

        async def runner(*args, **kwargs):
            calls.append(kwargs)
            yield {"type": "done"}

        monkeypatch.setitem(AGENT_RUNNERS, "claude", runner)
        with client.websocket_connect("/ws/chat", headers={"X-Nebula-Agent": "Codex"}) as ws:
            ws.send_json({"type": "send", "message": "hi", "agent": "claude", "personToken": PERSON_TOKEN})
            assert ws.receive_json()["code"] == "person_required"
        assert calls == []

    def test_the_person_starts_a_chat_with_either_token_name(self, client, monkeypatch):
        from services.chat_session import AGENT_RUNNERS

        calls = []

        async def runner(*args, **kwargs):
            calls.append(kwargs)
            yield {"type": "done"}

        monkeypatch.setitem(AGENT_RUNNERS, "codex", runner)
        with client.websocket_connect("/ws/chat") as ws:
            for name in ("personToken", "commonsToken"):
                ws.send_json({"type": "send", "message": "hi", "agent": "codex", name: PERSON_TOKEN})
                assert ws.receive_json()["type"] == "done"
        assert len(calls) == 2

    def test_dispatch_registers_both_agents(self):
        """The dispatch table exposes claude and codex; Daedalus was removed."""
        import sys
        from pathlib import Path
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from services.chat_session import AGENT_RUNNERS
        assert "claude" in AGENT_RUNNERS
        assert "codex" in AGENT_RUNNERS
        assert "daedalus" not in AGENT_RUNNERS

    def test_unknown_agent_returns_error_event(self, client):
        """Sending a send payload with an unknown agent surfaces an error + done."""
        with client.websocket_connect("/ws/chat") as ws:
            ws.send_json({
                "type": "send", "personToken": PERSON_TOKEN,
                "message": "hi",
                "sessionId": None,
                "model": "claude-sonnet-4-6",
                "agent": "bogus",
                "autonomy": "auto",
            })
            first = ws.receive_json()
            assert first["type"] == "error"
            assert first["message"] == (
                "Nebula doesn\u2019t recognize the agent for this chat. Pick another with the model button "
                "at the top of the chat, then send again.")
            assert "bogus" not in first["message"] and "Valid:" not in first["message"]

            second = ws.receive_json()
            assert second["type"] == "done"

    @pytest.mark.parametrize("agent", ["claude", "codex"])
    def test_agent_and_graph_events_have_truthful_source(self, client, agent):
        """The Agent Log must never relabel Claude/Codex activity as another agent."""
        import asyncio
        from services.chat_actions import publish_action
        from services.chat_session import AGENT_RUNNERS

        original = AGENT_RUNNERS[agent]

        async def attributed_runner(*_args, **_kwargs):
            # What still publishes: a refused run's line no agent cursor carried (design).
            publish_action("Nebula couldn’t start the run. Add a prompt, then run the node again.")
            yield {
                "type": "tool_use",
                "toolUseId": "tool-1",
                "tool": "shell",
                "input": {"command": "nebula graph"},
                # A runner cannot relabel itself as a different agent.
                "source": "other-agent",
            }
            await asyncio.Future()

        AGENT_RUNNERS[agent] = attributed_runner
        try:
            with client.websocket_connect("/ws/chat") as ws:
                ws.send_json({
                    "type": "send", "personToken": PERSON_TOKEN,
                    "message": "inspect",
                    "agent": agent,
                    "autonomy": "auto",
                })
                graph_event = ws.receive_json()
                tool_event = ws.receive_json()

                assert graph_event["type"] == "thinking"
                assert graph_event["source"] == agent
                assert tool_event["type"] == "tool_use"
                assert tool_event["source"] == agent
        finally:
            AGENT_RUNNERS[agent] = original

    def test_chat_cancel_waits_for_backend_cleanup_before_confirmation(self, client):
        """Requested and confirmed are distinct WS states; no premature done."""
        import asyncio
        import threading
        from services.chat_session import AGENT_RUNNERS

        cleaned_up = threading.Event()
        original = AGENT_RUNNERS["claude"]

        async def cancellable_runner(*_args, **_kwargs):
            try:
                yield {"type": "thinking", "text": "working"}
                await asyncio.Future()
            finally:
                cleaned_up.set()

        AGENT_RUNNERS["claude"] = cancellable_runner
        try:
            with client.websocket_connect("/ws/chat") as ws:
                ws.send_json({
                    "type": "send", "personToken": PERSON_TOKEN,
                    "message": "work",
                    "agent": "claude",
                    "autonomy": "auto",
                })
                assert ws.receive_json() == {
                    "type": "thinking",
                    "text": "working",
                    "source": "claude",
                }

                ws.send_json({"type": "cancel"})
                requested = ws.receive_json()
                confirmed = ws.receive_json()

                assert requested == {
                    "type": "cancellation",
                    "status": "requested",
                    "active": True,
                    "source": "claude",
                }
                assert cleaned_up.is_set()
                assert confirmed == {
                    "type": "cancellation",
                    "status": "confirmed",
                    "active": False,
                    "source": "claude",
                }
        finally:
            AGENT_RUNNERS["claude"] = original

    def test_chat_cancel_without_active_turn_is_explicit_failure(self, client):
        with client.websocket_connect("/ws/chat") as ws:
            ws.send_json({"type": "cancel"})
            assert ws.receive_json() == {
                "type": "cancellation",
                "status": "failed",
                "active": False,
                "message": "No active response to cancel.",
                "source": "system",
            }

    def test_second_send_cannot_bypass_acknowledged_cancellation(self, client):
        """Concurrent sends are rejected; they never silently cancel a turn."""
        import asyncio
        import threading
        from services.chat_session import AGENT_RUNNERS

        cleaned_up = threading.Event()
        original = AGENT_RUNNERS["claude"]

        async def cancellable_runner(*_args, **_kwargs):
            try:
                yield {"type": "thinking", "text": "working"}
                await asyncio.Future()
            finally:
                cleaned_up.set()

        AGENT_RUNNERS["claude"] = cancellable_runner
        try:
            with client.websocket_connect("/ws/chat") as ws:
                ws.send_json({
                    "type": "send", "personToken": PERSON_TOKEN,
                    "message": "first",
                    "agent": "claude",
                    "autonomy": "auto",
                })
                assert ws.receive_json()["text"] == "working"

                ws.send_json({
                    "type": "send", "personToken": PERSON_TOKEN,
                    "message": "second",
                    "agent": "claude",
                    "autonomy": "auto",
                })
                rejected = ws.receive_json()
                assert rejected == {
                    "type": "error",
                    "message": "A response is still running. Stop it and wait for it to stop, then send again.",
                    "source": "system",
                }
                assert not cleaned_up.is_set()

                ws.send_json({"type": "cancel"})
                assert ws.receive_json()["status"] == "requested"
                assert ws.receive_json()["status"] == "confirmed"
                assert cleaned_up.is_set()
        finally:
            AGENT_RUNNERS["claude"] = original


class TestCinemaScenePersistsScene:
    """Regression for the scene-parity gap: agents and the Cinema Studio must be
    able to persist a `scene` spec on a cinema-scene node via the standard graph
    API. Before the fix, cinema-scene declared `params: []`, so `_validate_params`
    rejected the `scene` key with HTTP 400 — the Studio's persistSceneParam PUT
    failed silently and no agent could author a scene. The fix declares `scene`
    as a (hidden) param on the cinema-scene def so `_valid_param_keys` includes
    it and the validator accepts it through its normal declared-keys path.

    These run against the FastAPI TestClient, which imports `main` fresh and so
    loads the regenerated node_definitions.json without needing the live restart.
    """

    _SCENE = {
        "base": {"model": "nano-banana"},
        "aspectRatio": "1:1",
        "shots": [{"id": "s1", "prompt": "x"}],
    }
    # Every write fills a scene's missing fields (PR #198, M2):
    # this one only lacks the version.
    _STORED = {"version": 1, **_SCENE}

    def test_create_cinema_scene_node_with_scene_returns_200(self, client):
        resp = client.post(
            "/api/graph/node",
            json={"definitionId": "cinema-scene", "params": {"scene": self._SCENE}},
        )
        # The whole point: NOT a 400.
        assert resp.status_code == 200, resp.text
        node = resp.json()
        short_id = node["id"]
        try:
            assert node["params"]["scene"] == self._STORED
        finally:
            client.delete(f"/api/graph/node/{short_id}")

    def test_put_scene_on_cinema_scene_node_persists(self, client):
        # Create an empty cinema-scene node first (mirrors the Studio flow:
        # node dropped, then persistSceneParam PUTs the scene).
        create = client.post(
            "/api/graph/node",
            json={"definitionId": "cinema-scene", "params": {}},
        )
        assert create.status_code == 200, create.text
        short_id = create.json()["id"]
        try:
            resp = client.put(
                f"/api/graph/node/{short_id}",
                json={"params": {"scene": self._SCENE}},
            )
            assert resp.status_code == 200, resp.text
            # The scene must survive into the persisted node params.
            # GET /api/graph returns cli_graph.get_state(): nodes are flat
            # dicts with params at the top level (not under a `data` key).
            graph = client.get("/api/graph").json()
            node = next(n for n in graph["nodes"] if n["id"] == short_id)
            # An authoring PUT seeds new shot runtime as idle; imported media
            # uses the separate graph-import contract.
            assert node["params"]["scene"] == {
                **self._STORED,
                "shots": [{**shot, "output": {"status": "idle"}}
                          for shot in self._SCENE["shots"]],
            }
        finally:
            client.delete(f"/api/graph/node/{short_id}")

    def test_import_restores_shot_outputs_saved_edges_and_manual_reconnection(self, client):
        scene = {
            **self._SCENE,
            "shots": [
                {"id": "opening", "prompt": "A green logo",
                 "output": {"status": "done", "imageUrl": "https://example.test/logo.png"},
                 "variations": [{"url": "https://example.test/logo.png", "seed": 7}],
                 "selectedVariation": 0},
                {"id": "close-up", "prompt": "The logo close up"},
            ],
        }
        outputs = {"shot_opening": {"type": "Image", "value": "https://example.test/logo.png"}}
        response = client.post("/api/graph/import", json={
            "nodes": [
                {"id": "saved-scene", "definitionId": "cinema-scene", "params": {"scene": scene},
                 "outputs": outputs, "position": {"x": 10, "y": 20}},
                {"id": "saved-model", "definitionId": "nano-banana", "params": {}},
            ],
            "edges": [{"source": "saved-scene", "sourceHandle": "shot_opening",
                       "target": "saved-model", "targetHandle": "images"}],
        })
        assert response.status_code == 200, response.text
        imported = response.json()
        scene_id, model_id = (imported["idMap"][key] for key in ["saved-scene", "saved-model"])
        exported = client.get("/api/graph/export").json()
        node = next(node for node in exported["nodes"] if node["id"] == scene_id)
        assert node["type"] == "cinemaSceneNode"
        assert node["data"]["params"]["scene"] == {"version": 1, **scene}
        assert node["data"]["outputs"] == outputs
        assert node["data"]["dynamicOutputPorts"] == [
            {"id": "shot_opening", "label": "Shot 1", "dataType": "Image", "required": False},
            {"id": "shot_close-up", "label": "Shot 2", "dataType": "Image", "required": False},
        ]
        saved_edge = exported["edges"][0]
        assert (saved_edge["source"], saved_edge["sourceHandle"], saved_edge["target"], saved_edge["targetHandle"]) == (
            scene_id, "shot_opening", model_id, "images")

        # This is the persistence request sent after dragging the second shot's
        # visible output handle to the same multiple-image target after import.
        connected = client.post("/api/graph/connect", json={
            "source": scene_id, "sourceHandle": "shot_close-up", "target": model_id, "targetHandle": "images",
        })
        assert connected.status_code == 200, connected.text
        graph = client.get("/api/graph/export").json()
        assert len(graph["edges"]) == 2
        assert next(edge for edge in graph["edges"] if edge["id"] == saved_edge["id"]) == saved_edge
        restored_node = next(node for node in graph["nodes"] if node["id"] == scene_id)
        assert restored_node["data"]["params"]["scene"] == {"version": 1, **scene}
        assert restored_node["data"]["outputs"] == outputs

        for handle, target_handle in [("shot_removed", "images"), ("shot_opening", "prompt")]:
            rejected = client.post("/api/graph/connect", json={
                "source": scene_id, "sourceHandle": handle, "target": model_id, "targetHandle": target_handle,
            })
            assert rejected.status_code == 400, rejected.text
        assert len(client.get("/api/graph/export").json()["edges"]) == 2

    def test_import_rejects_a_shot_output_of_the_wrong_type(self, client):
        response = client.post("/api/graph/import", json={
            "nodes": [{"id": "scene", "definitionId": "cinema-scene", "params": {"scene": self._SCENE},
                       "outputs": {"shot_s1": {"type": "Video", "value": "https://example.test/asset"}}}],
            "edges": [],
        })
        assert response.status_code == 400, response.text
        assert client.get("/api/graph").json()["nodes"] == []

    def test_import_drops_a_shot_output_no_shot_owns(self, client):
        """PR #198: a port no shot owns (a removed shot's late
        image, or a made-up one) is dropped on a lenient import, with any wire
        from it, instead of refusing the file; its value never lands."""
        response = client.post("/api/graph/import", json={
            "nodes": [{"id": "scene", "definitionId": "cinema-scene", "params": {"scene": self._SCENE},
                       "outputs": {"shot_removed": {"type": "Image", "value": "https://example.test/asset"}}}],
            "edges": [],
        })
        assert response.status_code == 200, response.text
        node = client.get("/api/graph/export").json()["nodes"][0]
        assert "shot_removed" not in (node["data"].get("outputs") or {})

    def test_saved_zip_restore_accepts_the_scene_generated_output_and_wire(self, client):
        import io
        import zipfile

        graph = {
            "version": 3, "name": "Saved Cinema shots", "createdAt": "2026-10-07T00:00:00Z",
            "nodes": [
                {"id": "scene", "type": "cinemaSceneNode", "position": {"x": 10, "y": 20},
                 "data": {"label": "Storyboard", "definitionId": "cinema-scene",
                          "params": {"scene": self._SCENE}, "state": "complete",
                          "outputs": {"shot_s1": {"type": "Image", "value": "https://example.test/logo.png"}}}},
                {"id": "model", "type": "model-node", "position": {"x": 400, "y": 20},
                 "data": {"label": "Nano Banana", "definitionId": "nano-banana", "params": {}}},
            ],
            "edges": [{"id": "saved-wire", "type": "typed-edge", "source": "scene",
                       "sourceHandle": "shot_s1", "target": "model", "targetHandle": "images"}],
        }
        bundle = io.BytesIO()
        with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("graph.json", json.dumps(graph))
        restored = client.post("/api/outputs/restore", content=bundle.getvalue(),
                               headers={"Content-Type": "application/zip"})
        assert restored.status_code == 200, restored.text
        assert restored.json()["graph"] == graph
        assert restored.json()["urlMapping"] == {}
        assert client.get("/api/graph").json()["nodes"] == []


def _review_quick_edit(client, person, *, body):
    """An edit omits input charges. An agent must ask, then a person
    reviews that exact request before the image plumbing runs."""
    denied = client.post("/api/quick", json=body)
    assert denied.status_code == 403 and "subtotal" in denied.text
    pending = client.post("/api/quick", json=body, headers=http_person(person.headers))
    assert pending.status_code == 409, pending.text
    review = pending.json()["detail"]
    assert review["code"] == "run_cost_review_required" and review["subtotal"] is not None
    return client.post("/api/quick", headers=http_person(person.headers), json={**body, "costReviewId": review["reviewId"]})


@pytest.mark.usefixtures("spending_limits_off")  # quick plumbing, not spending limits
class TestQuickImageInputParams:
    """Regression: /api/quick previously built image-input nodes with
    ``params={"value": <path>}``, but the engine resolves image/video/audio
    inputs via ``params["filePath"]`` (execution/engine.py). The mismatch made a
    local file reference unreadable (observed: ``[Errno 21] Is a directory: '.'``).
    """

    def test_quick_image_reference_writes_filePath_not_value(
        self, client, person, tmp_path, monkeypatch
    ):
        import main

        img = tmp_path / "ref.png"
        img.write_bytes(b"\x89PNG\r\n\x1a\n")  # minimal PNG-ish bytes

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes
            captured["edges"] = edges
            # No real model call — just record what the route assembled.

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": str(img)},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code == 200, resp.text

        input_nodes = [
            n for n in captured["nodes"] if n.definition_id == "image-input"
        ]
        assert len(input_nodes) == 1, "quick image ref should build one image-input node"
        params = input_nodes[0].params

        # The handler reads `filePath` (absolute) — `value` alone is unreadable.
        assert "filePath" in params, f"missing filePath; got {params!r}"
        file_path = params["filePath"]
        assert isinstance(file_path, str) and file_path
        assert Path(file_path).is_absolute(), file_path
        # Must resolve to a real file, not a bare dir like '.' (the old bug).
        assert Path(file_path).is_file(), file_path
        assert params.get("value") != "."

        # And the engine's own resolution would read a non-empty path.
        assert input_nodes[0].params.get("filePath", "") != ""

    def test_quick_text_input_still_uses_value(self, client, monkeypatch):
        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "gpt-image-1-generate",
                "inputs": {"prompt": "a red balloon"},
                "params": {},
            },
        )
        assert resp.status_code == 200, resp.text

        text_nodes = [
            n for n in captured["nodes"] if n.definition_id == "text-input"
        ]
        assert len(text_nodes) == 1
        assert text_nodes[0].params == {"value": "a red balloon"}


@pytest.mark.usefixtures("spending_limits_off")  # quick plumbing, not spending limits
class TestQuickMultiImageInput:
    """/api/quick array inputs: a JSON array targeting an Image-typed port
    (a single ``image`` port or an ``images`` port with ``multiple: true``)
    must become ONE typed multi-image input node whose output is
    ``PortValueDict(type="Image", value=[url1, url2, ...])``.

    Previously arrays fell through to text-input handling, so the downstream
    node received a text dump of the JSON array instead of an image list.
    """

    def test_array_creates_one_typed_multi_image_node(self, client, monkeypatch):
        import asyncio

        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, handler_registry, **kwargs):
            captured["nodes"] = nodes
            captured["edges"] = edges
            captured["registry"] = handler_registry

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        urls = ["https://example.com/a.png", "https://example.com/b.png"]
        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"prompt": "combine these", "images": urls},
                "params": {},
            },
        )
        assert resp.status_code == 200, resp.text

        multi = [
            n for n in captured["nodes"] if n.definition_id == "multi-image-input"
        ]
        assert len(multi) == 1, "array input should build exactly one multi-image node"
        assert multi[0].params["filePaths"] == urls

        # No text-input node may be created for the images port (the old bug);
        # the only text-input here is the scalar prompt.
        text_nodes = [
            n for n in captured["nodes"] if n.definition_id == "text-input"
        ]
        assert len(text_nodes) == 1
        assert text_nodes[0].params == {"value": "combine these"}

        edge = next(e for e in captured["edges"] if e.source == multi[0].id)
        assert edge.source_handle == "image"
        assert edge.target == "_quick_main"
        assert edge.target_handle == "images"

        # The request-scoped handler registry carries the temp node's handler,
        # which emits the typed Image list output.
        handler = captured["registry"].get("multi-image-input")
        assert handler is not None, "multi-image-input handler not registered"
        outputs = asyncio.run(handler(multi[0], {}, {}))
        assert outputs == {"image": {"type": "Image", "value": urls}}

    def test_downstream_receives_image_list_not_text(self, client, monkeypatch):
        """End-to-end (in-process): the real engine resolves the temp node's
        output into the target's ``images`` port as a typed Image list."""
        import main

        seen = {}

        async def _spy_main_handler(node, inputs, api_keys):
            seen["inputs"] = inputs
            return {"image": {"type": "Image", "value": "out.png"}}

        monkeypatch.setattr(
            main,
            "get_handler_registry",
            lambda emit=None: {"nano-banana-fal-edit": _spy_main_handler},
        )
        monkeypatch.setattr(main, "execution_cache", None)

        urls = ["https://example.com/one.png", "https://example.com/two.png"]
        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"images": urls},
                "params": {"prompt": "combine these"},
            },
        )
        assert resp.status_code == 200, resp.text

        images_input = seen["inputs"]["images"]
        assert images_input.type == "Image"
        assert isinstance(images_input.value, list)
        assert images_input.value == urls

    def test_array_for_single_image_port_also_delivers_list(self, client, person, monkeypatch):
        """A non-``multiple`` Image port (gpt-image-1-edit ``image``) still
        receives the array as an image list, not text."""
        import main

        seen = {}

        async def _spy_main_handler(node, inputs, api_keys):
            seen["inputs"] = inputs
            return {"image": {"type": "Image", "value": "out.png"}}

        monkeypatch.setattr(
            main,
            "get_handler_registry",
            lambda emit=None: {"gpt-image-1-edit": _spy_main_handler},
        )
        monkeypatch.setattr(main, "execution_cache", None)

        urls = ["https://example.com/x.png", "https://example.com/y.png"]
        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": urls, "prompt": "combine these"},
                "params": {},
            },
        )
        assert resp.status_code == 200, resp.text

        image_input = seen["inputs"]["image"]
        assert image_input.type == "Image"
        assert image_input.value == urls

    def test_single_url_still_creates_scalar_image_input(self, client, person, monkeypatch):
        """Backward compat: a single (non-array) string must keep building a
        scalar image-input node — never a multi-image node."""
        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": "https://example.com/ref.png"},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code == 200, resp.text

        assert not [
            n for n in captured["nodes"] if n.definition_id == "multi-image-input"
        ]
        image_nodes = [
            n for n in captured["nodes"] if n.definition_id == "image-input"
        ]
        assert len(image_nodes) == 1
        assert isinstance(image_nodes[0].params.get("filePath"), str)

    def test_array_with_invalid_items_rejected(self, client, monkeypatch):
        import main

        async def _fake_execute_graph(**kwargs):
            pytest.fail("execute_graph must not run when item validation fails")

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {
                    "images": ["https://ok.example/a.png", "not a url or path", 42],
                },
            },
        )
        assert resp.status_code == 400
        detail = resp.json()["detail"]
        assert "not a url or path" in detail
        assert "42" in detail

    def test_empty_array_rejected(self, client, monkeypatch):
        import main

        async def _fake_execute_graph(**kwargs):
            pytest.fail("execute_graph must not run for an empty image array")

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"images": []},
            },
        )
        assert resp.status_code == 400

    def test_array_local_paths_normalized_data_uri_preserved(
        self, client, tmp_path, monkeypatch
    ):
        import main

        img = tmp_path / "ref.png"
        img.write_bytes(b"\x89PNG\r\n\x1a\n")
        data_uri = "data:image/png;base64,iVBORw0KGgo="

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"images": [str(img), data_uri]},
            },
        )
        assert resp.status_code == 200, resp.text

        multi = [
            n for n in captured["nodes"] if n.definition_id == "multi-image-input"
        ]
        assert len(multi) == 1
        refs = multi[0].params["filePaths"]
        assert Path(refs[0]).is_absolute() and Path(refs[0]).is_file()
        assert refs[1] == data_uri  # data URIs pass through untouched

    def test_handler_raises_for_missing_local_file(self, client):
        """Mirrors engine._image_input_output: a missing local file fails at
        the source instead of silently sending zero references downstream."""
        import asyncio

        import main

        node = main.GraphNode(
            id="_quick_input_1",
            definition_id="multi-image-input",
            params={"filePaths": ["/definitely/missing/nope.png"]},
            outputs={},
        )
        with pytest.raises(ValueError, match="not found"):
            asyncio.run(main._quick_multi_image_input_handler(node, {}, {}))

    def test_array_for_text_port_keeps_legacy_behavior(self, client, monkeypatch):
        """Arrays targeting non-Image ports are out of scope: they keep the
        pre-existing text-input fall-through."""
        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "gpt-image-1-generate",
                "inputs": {"prompt": ["a", "b"]},
                "params": {},
            },
        )
        assert resp.status_code == 200, resp.text

        assert not [
            n for n in captured["nodes"] if n.definition_id == "multi-image-input"
        ]
        text_nodes = [
            n for n in captured["nodes"] if n.definition_id == "text-input"
        ]
        assert len(text_nodes) == 1
        assert text_nodes[0].params == {"value": ["a", "b"]}


@pytest.mark.usefixtures("spending_limits_off")  # quick plumbing, not spending limits
class TestQuickScalarUrlAndErrorPropagation:
    """Scrutiny fixes for /api/quick:

    1. Scalar http(s) URLs and data: URIs must reach the temp input node
       as-is — ``Path.resolve()`` would turn ``https://host/ref.png`` into a
       bogus local path like ``/cwd/https:/host/ref.png``.
    2. A failed temporary input node (e.g. a missing local file) must
       surface as an HTTP error — not HTTP 200 with empty outputs, which is
       what happens when only the ``_quick_main`` error key is checked.
    """

    def test_scalar_http_url_not_path_resolved(self, client, person, monkeypatch):
        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        url = "https://example.com/ref.png"
        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": url},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code == 200, resp.text

        image_nodes = [
            n for n in captured["nodes"] if n.definition_id == "image-input"
        ]
        assert len(image_nodes) == 1
        # The URL must reach the node untouched — the old code resolved it
        # into a bogus local path like "/cwd/https:/example.com/ref.png".
        assert image_nodes[0].params["filePath"] == url

    def test_scalar_data_uri_not_path_resolved(self, client, person, monkeypatch):
        import main

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        data_uri = "data:image/png;base64,iVBORw0KGgo="
        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": data_uri},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code == 200, resp.text

        # However the data URI is classified, it must pass through verbatim —
        # never mangled into a resolved filesystem path.
        temp_nodes = [n for n in captured["nodes"] if n.id != "_quick_main"]
        assert len(temp_nodes) == 1
        assert data_uri in temp_nodes[0].params.values()

    def test_scalar_local_path_still_resolved(self, client, person, tmp_path, monkeypatch):
        import main

        img = tmp_path / "ref.png"
        # Non-image bytes so _normalize_image_input_params skips the
        # chat-uploads import rewrite and keeps the path the route produced.
        img.write_bytes(b"not-a-real-image")
        subdir = tmp_path / "sub"
        subdir.mkdir()
        unnormalized = str(subdir / ".." / "ref.png")

        captured = {}

        async def _fake_execute_graph(*, nodes, edges, **kwargs):
            captured["nodes"] = nodes

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": unnormalized},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code == 200, resp.text

        image_nodes = [
            n for n in captured["nodes"] if n.definition_id == "image-input"
        ]
        assert len(image_nodes) == 1
        file_path = image_nodes[0].params["filePath"]
        # Local paths keep the Path.resolve() treatment: the ".." segment is
        # normalized away and the result is an absolute path to a real file.
        assert file_path == str(img.resolve())
        assert Path(file_path).is_file()

    def test_array_with_missing_local_path_returns_400(self, client, monkeypatch):
        import main

        async def _fake_execute_graph(**kwargs):
            pytest.fail("execute_graph must not run when a local file is missing")

        monkeypatch.setattr(main, "execute_graph", _fake_execute_graph)

        missing = "/definitely/missing/nope.png"
        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"images": ["https://ok.example/a.png", missing]},
            },
        )
        assert resp.status_code == 400
        detail = resp.json()["detail"]
        assert "nope.png" in detail

    def test_failed_temp_input_node_returns_error_not_empty_200(
        self, client, person, monkeypatch
    ):
        """Real-graph run: a missing scalar local file fails the temp
        image-input node, so the main node is never scheduled. The endpoint
        must propagate that failure as an HTTP error instead of returning
        200 with empty outputs."""
        import main

        monkeypatch.setattr(main, "execution_cache", None)

        resp = _review_quick_edit(
            client, person,
            body={
                "definitionId": "gpt-image-1-edit",
                "inputs": {"image": "/definitely/missing/nope.png"},
                "params": {"prompt": "make it blue"},
            },
        )
        assert resp.status_code in (400, 500), resp.text
        detail = resp.json()["detail"]
        assert "nope.png" in detail

    def test_array_of_urls_succeeds_with_nonempty_outputs(
        self, client, monkeypatch
    ):
        """An all-URL array runs the real graph end-to-end and returns the
        main node's outputs (regression guard for the error-propagation
        change: valid runs must not be mistaken for failures)."""
        import main

        seen = {}

        async def _spy_main_handler(node, inputs, api_keys):
            seen["inputs"] = inputs
            return {"image": {"type": "Image", "value": "out.png"}}

        monkeypatch.setattr(
            main,
            "get_handler_registry",
            lambda emit=None: {"nano-banana-fal-edit": _spy_main_handler},
        )
        monkeypatch.setattr(main, "execution_cache", None)

        urls = ["https://example.com/one.png", "https://example.com/two.png"]
        resp = client.post(
            "/api/quick",
            json={
                "definitionId": "nano-banana-fal-edit",
                "inputs": {"images": urls},
                "params": {},
            },
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["outputs"] == {"image": {"type": "Image", "value": "out.png"}}

        images_input = seen["inputs"]["images"]
        assert images_input.type == "Image"
        assert images_input.value == urls

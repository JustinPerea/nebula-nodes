from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, PrivateAttr, field_validator


def valid_node_id(value: str) -> bool:
    return bool(value) and value != "." and not any(part in value for part in ("/", "\\", "..", "\0"))


class PortValueDict(BaseModel):
    type: str
    value: str | list[Any] | dict[str, Any] | None = None


class DraftIDValue(PortValueDict):
    """A draft can also leave a selector on an Any port."""
    type: Literal["Text", "Any"]
    value: str
    draftProvider: Literal["fal", "krea"]
    draftPlan: bool = False


class DraftOrigin(BaseModel):
    draftProvider: Literal["fal", "krea"]
    draftPlan: bool = False


class DraftArrayValue(PortValueDict):
    """Indices of draft IDs within an array, without duplicating their values."""
    type: Literal["Array", "Any"]
    value: list[Any]
    draftItems: dict[str, DraftOrigin]


class GraphNode(BaseModel):
    id: str
    definition_id: str = Field(alias="definitionId")
    params: dict[str, Any] = Field(default_factory=dict)
    outputs: dict[str, DraftIDValue | DraftArrayValue | PortValueDict] = Field(default_factory=dict)
    # Execution-local proof of Cinema runtime produced by this handler. It is
    # never accepted from JSON or serialized into graph/recipe history.
    _cinema_produced_outputs: dict[str, Any] = PrivateAttr(default_factory=dict)

    model_config = {"populate_by_name": True}

    @field_validator("id")
    @classmethod
    def check_id(cls, value: str) -> str:
        if not valid_node_id(value):
            raise ValueError("A node ID must be non-empty and cannot contain path components")
        return value


class GraphEdge(BaseModel):
    id: str
    source: str
    source_handle: str | None = Field(None, alias="sourceHandle")
    target: str
    target_handle: str | None = Field(None, alias="targetHandle")

    model_config = {"populate_by_name": True}


class RunLine(BaseModel):
    """One charge as the person saw it. Amounts are decimal strings."""
    id: str
    provider: str | None
    mode: str
    routeId: str | None
    billing: Literal["paid", "plan", "mayCost", "free"]
    runs: int = Field(ge=0, strict=True)
    maximum: str = Field(pattern=r"^(unknown|[0-9]+(\.[0-9]+)?)$", max_length=400)
    subtotal: str | None = Field(None, pattern=r"^[0-9]+(\.[0-9]+)?$", max_length=400)


class RunDecision(BaseModel):
    """The server clock sample the tab already held when the person pressed Run."""
    # An older tab sends only a wall time. Give it a refresh instruction
    # at the admission check instead of a request-format error.
    clock: str | None = Field(None, max_length=64)
    scope: Literal["graph", "node", "cluster", "studio", "history"]
    passes: int = Field(ge=1, le=4, strict=True)
    seed: int | None = None
    lines: list[RunLine]


class ReviewedRun(BaseModel):
    cost_review_id: str | None = Field(None, alias="costReviewId", max_length=64)
    run_receipt: RunDecision | None = Field(None, alias="runReceipt")
    preserve_graph_params: bool = Field(False, alias="preserveGraphParams")

    @property
    def preparing_receipt(self) -> bool:
        return self.run_receipt is not None and not self.cost_review_id


class ExecuteRequest(ReviewedRun):
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    run_id: str | None = Field(None, alias="runId")
    # The run the person approved by accepting a proposal (services/run_approvals.py).
    approval_id: str | None = Field(None, alias="approvalId", max_length=64)

    model_config = {"populate_by_name": True}


class ExecuteNodeRequest(ReviewedRun):
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    target_node_id: str = Field(alias="targetNodeId")
    run_id: str | None = Field(None, alias="runId")
    # The run the person approved by accepting a proposal (services/run_approvals.py).
    approval_id: str | None = Field(None, alias="approvalId", max_length=64)
    # The agents' paid placeholders the person confirmed running: the
    # person's direct run over any runs only with exactly these (main.execute_node).
    confirmed_placeholders: list[str] | None = Field(None, alias="confirmedPlaceholders", max_length=500)
    # The upper total (USD, list prices) the person's dialog showed for that
    # run: it runs only when Nebula's own estimate is no higher.
    confirmed_cost: float | None = Field(None, alias="confirmedCost", ge=0, le=1_000_000)

    model_config = {"populate_by_name": True}


class GenerateShotRequest(ReviewedRun):
    """Regenerate a SINGLE shot of a cinema-scene node. Carries the full graph
    (nodes + edges) like ExecuteNodeRequest so upstream character/image inputs
    resolve, plus the cinema node id and the target shot id."""

    nodes: list[GraphNode]
    edges: list[GraphEdge]
    node_id: str = Field(alias="nodeId")
    shot_id: str = Field(alias="shotId")
    run_id: str | None = Field(None, alias="runId")
    # Optional explicit base seed. With `variations` > 1 the batch uses
    # seed, seed+1, … (or random seeds when omitted).
    seed: int | None = None
    # When > 1, regenerate the shot this many times at distinct seeds and store
    # the results as selectable variations. None / 1 → a single canonical run.
    # Bounded 1–4 server-side (matches the panel stepper) so a raw POST can't
    # queue an unbounded run of real base-model calls.
    variations: int | None = Field(None, ge=1, le=4)
    # A shot is the person's direct run of the scene: the agents' paid
    # placeholders it runs, and the total the dialog showed, as ExecuteNodeRequest.
    confirmed_placeholders: list[str] | None = Field(None, alias="confirmedPlaceholders", max_length=500)
    confirmed_cost: float | None = Field(None, alias="confirmedCost", ge=0, le=1_000_000)

    model_config = {"populate_by_name": True}


class PromoteShotVariationRequest(BaseModel):
    """Promote one stored variation to the canonical shot output and port."""

    node_id: str = Field(alias="nodeId")
    shot_id: str = Field(alias="shotId")
    index: int = Field(ge=0)

    model_config = {"populate_by_name": True}

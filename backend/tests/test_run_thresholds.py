"""The per-run boundary must be the same for the canvas and both agent clients."""
import pytest

from services import agent_spend
from tests.test_agent_spend import DEFINITIONS, pricing


def decision(count, price, *, threshold=1, caps=None, spent=0, separate=False, where="mcp", passes=1):
    definitions = dict(DEFINITIONS)
    prices = pricing(price)
    targets = [f"n{i+1}" for i in range(count)]
    items = []
    for target in targets:
        model = f"paid-{target}" if separate else "paid"
        definitions[model] = {**DEFINITIONS["paid"], "id": model}
        prices["nodes"][model] = prices["nodes"]["paid"]
        items.append({"id": target, "definitionId": model, "params": {}})
    return agent_spend.decide(
        items, [], settings={"runCostConfirmUsd": threshold, "agentSpend": caps or {}},
        pricing=prices, definitions=definitions, spent=agent_spend.Spent(total=spent),
        how_to_ask=agent_spend.propose_hint(targets, where), passes=passes,
    )


@pytest.mark.parametrize("where", ["cli", "mcp"])
@pytest.mark.parametrize("separate", [False, True])
def test_agent_run_asks_at_exactly_ten_dimes(where, separate):
    assert decision(9, 0.1, where=where, separate=separate).refusal is None
    assert decision(10, 0.1, where=where, separate=separate).refusal
    assert decision(11, 0.1, where=where, separate=separate).refusal


@pytest.mark.parametrize("where", ["cli", "mcp"])
def test_refusal_example_keeps_all_eleven_targets(where):
    refusal = decision(11, 0.1, where=where).refusal
    assert refusal and all(f"n{i}" in refusal for i in range(1, 12))


def test_model_limit_is_inclusive_while_a_session_can_spend_exactly_its_budget():
    caps = {"models": {"paid": {"perRunUsd": 1.0}}}
    assert decision(10, 0.1, threshold=None, caps=caps).refusal
    assert decision(1, 0.1, spent=0.2, caps={"sessionUsd": 0.3}).refusal is None
    assert decision(1, 0.100001, spent=0.2, caps={"sessionUsd": 0.3}).refusal


def test_the_price_and_the_limit_can_both_be_smaller_than_a_cent():
    assert decision(7, 0.000001, threshold=0.000007).refusal
    assert decision(7, 0.000001, threshold=0.000008).refusal is None


@pytest.mark.parametrize("where", ["cli", "mcp"])
def test_three_variations_of_a_measured_amount_reach_the_exact_limit(where):
    assert decision(1, 0.0030004, passes=3, threshold=0.0090012, where=where).refusal
    assert decision(1, 0.0030004, passes=3, threshold=0.0090013, where=where).refusal is None


@pytest.mark.parametrize("where", ["cli", "mcp"])
@pytest.mark.parametrize("count", [7, 11, 13])
def test_every_suggested_proposal_fits_and_together_they_cover_the_run(where, count):
    import re
    from services.canvas_proposals import parse_spec

    refusal = decision(count, 0.2, where=where).refusal
    assert refusal
    pattern = r"`nebula propose ([^`]+)`" if where == "cli" else r"propose_change \(run: ([^)]+)\)"
    calls = re.findall(pattern, refusal)
    proposed = [parse_spec({"note": "Render the river shots", "run": re.findall(r"\bn\d+\b", call)})
                for call in calls]
    assert [node for proposal in proposed for node in proposal.run] == [f"n{i+1}" for i in range(count)]
    assert "one at a time" in refusal and "again" in refusal

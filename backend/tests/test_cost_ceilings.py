"""Agents and cards show the same ceiling, after the full multiplication."""
import pytest

from services import money


@pytest.mark.parametrize(("low", "high", "shown", "upper"), [
    (0.235 * 5, 0.235 * 5, "~$1.18", "$1.18"),
    (0.439 * 5, 0.439 * 5, "~$2.20", "$2.20"),
    (0.59 * 21 * 3, 0.59 * 21 * 3, "~$37.17", "$37.17"),
    (0.001, 0.044, "Up to $0.05", "$0.044"),
    (0.012, 0.024, "$0.01–0.03", "$0.024"),
])
def test_proposals_keep_the_upper_limit(low, high, shown, upper):
    assert money.chip_label(low, high, False) == shown
    assert money.usd_upper(high) == upper


@pytest.mark.parametrize("high, amount", [
    (0.235 * 5, "$1.18"), (0.439 * 5, "$2.20"), (0.59 * 21 * 3, "$37.17"), (0.07412, "$0.075"),
])
def test_cli_reports_the_same_upper_limit_for_catalog_prices_and_proposals(high, amount):
    from cli.formatter import _cost_line, agent_node_price, format_price_line

    price = [high, high]
    assert agent_node_price({"usd": price}) == amount
    assert amount in format_price_line({"price": {"atDefaultsUsd": price}})
    estimate = {"low": high, "high": high}
    assert amount in _cost_line({"paidRuns": 1, "estimate": estimate})


def test_an_incomplete_proposal_shows_a_subtotal_in_the_cli():
    from cli.formatter import _cost_line

    estimate = {"low": 0.012, "high": 0.235 * 5, "open": True}
    assert "listed subtotal $0.012–1.18" in _cost_line({"paidRuns": 2, "estimate": estimate})

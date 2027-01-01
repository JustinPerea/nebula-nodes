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

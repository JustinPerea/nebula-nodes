"""Money as Nebula writes it, in one place (PR #198).

The same forms as in the frontend (frontend/src/lib/pricing.ts
``formatSpentUsd`` and ``formatUsd``); both read the table in
contracts/fixtures/money/cases.json, so neither side can drift:

- ``usd_spent``: what was spent, to the cent, as Settings and ``nebula spend``
  show it ("$3.40", "$1,234.50"). "$0.00" only ever means nothing: a
  non-zero amount that rounds to no cents is "<$0.01" (design, PR #198).
- ``usd_amount`` shows a price or a limit in settings with two significant
  figures under $0.10 ("$0.0047"), cents under $10 ("$0.43", "$4.20") and
  whole dollars from $10 ("$12"). It is
  rounded first and the form is picked from the rounded value, so $0.0995
  is "$0.10" (never "$0.1") and $9.996 is "$10" (never "$10.00").

- ``usd_upper`` and ``usd_estimate`` round a run maximum or range outward
  after multiplication. They keep cents above $10 when needed.

Negative and non-finite amounts are clamped to nothing. No form has a
use for them: what was spent and what a run costs are sums of prices, and
the only way to get below zero is float noise from a subtraction (a limit
minus what was used), where "nothing left" is the true reading. A refund
would need its own words, not a minus sign ("$-0.00").

An amount under a millionth of a dollar is "<$0.000001": two
significant figures of a float denormal would be 324 decimals, past what a
float can scale to, and no price Nebula shows is that small. An amount above
$10 trillion (``CEILING_USD``) is ">$10,000,000,000,000" (">$10,000,000,000,000.00"
spent): past it the figures are float noise (cents stop being
exact near 9e13), and at 1.8e308 ``value * 100`` is infinite. No amount up to
the largest float raises. frontend/src/lib/pricing.ts has the same rule.

Rounding is spelled out (half up on the binary value) instead of left to
each language's formatter, so Python and JavaScript agree on every amount.
"""
from __future__ import annotations

import math
from decimal import Decimal
from typing import Any

UNDER_A_CENT = "<$0.01"
# The smallest amount usd_amount writes in figures.
TINY_USD = 0.000001
UNDER_TINY = "<$0.000001"
# The largest amount written in figures; above it, the ceiling.
CEILING_USD = 1e13
OVER_CEILING = ">$10,000,000,000,000"
OVER_CEILING_SPENT = ">$10,000,000,000,000.00"


def _clamped(amount: Any) -> float:
    if isinstance(amount, bool) or not isinstance(amount, (int, float)):
        return 0.0
    value = float(amount)
    return value if math.isfinite(value) and value > 0 else 0.0


def _half_up(value: float) -> int:
    return math.floor(value + 0.5)


def _cents_text(cents: int) -> str:
    return f"${cents // 100:,}.{cents % 100:02d}"


def usd_spent(amount: Any) -> str:
    """What was spent, to the cent: "$0.00" for nothing, "<$0.01" for a
    non-zero amount under half a cent."""
    value = _clamped(amount)
    if value > CEILING_USD:
        return OVER_CEILING_SPENT
    cents = _half_up(value * 100)
    if cents == 0:
        return UNDER_A_CENT if value > 0 else "$0.00"
    return _cents_text(cents)


def _two_figures(value: float) -> tuple[float, int]:
    """``value`` (0 < value < 0.1) to two significant figures, and how many
    decimals that takes.

    The same on every platform: ``scale`` is an exact int,
    ``*`` and ``/`` are correctly rounded, and the carry check is integer
    arithmetic (it was ``rounded >= 10 ** (exponent + 1)``, a libm ``pow``).
    ``math.log10`` is the one libm call. A last-ulp error in it can only move
    ``exponent`` by one, for a value within an ulp of a power of ten P, and
    that is self-correcting: at or just above P the right exponent gives
    ``figures`` 10 and one too low gives 100 (which drops a decimal); just
    below P the right one gives 100 and one too high gives 10. Each pair is
    the same rounded value (P, correctly rounded) with the same decimals.
    test_pr198_fix5 shifts log10 by an ulp both ways over the fuzz table."""
    exponent = math.floor(math.log10(value))
    decimals = 1 - exponent
    scale = 10 ** decimals
    figures = _half_up(value * scale)
    rounded = figures / scale
    if figures >= 100:
        # 0.0995 -> 0.10: one figure fewer after the point.
        decimals -= 1
    return rounded, decimals


def usd_amount(amount: Any) -> str:
    """A price, limit or cost: "$0" for nothing, two significant figures
    under $0.10, cents under $10, whole dollars from $10."""
    value = _clamped(amount)
    if value == 0:
        return "$0"
    if value > CEILING_USD:
        return OVER_CEILING
    if value < TINY_USD:
        return UNDER_TINY
    if value < 0.1:
        rounded, decimals = _two_figures(value)
        if rounded < 0.1:
            text = f"{rounded:.{decimals}f}".rstrip("0")
            return f"${text}"
    cents = _half_up(value * 100)
    if cents < 1000:
        return _cents_text(cents)
    return f"${_half_up(value):,}"


# -- a run chip's label ------------------------------------------------------
# frontend/src/lib/pricing.ts chipEstimate and chipLabel, for the proposal's
# plan line (canvas_proposals.plan_line): agents read the same price words
# the person reads on the card. Both read contracts/fixtures/money/chips.json.

CHIP_FLOOR_USD = 0.01
UNPRICED_SUFFIX = " + unpriced"


def _bound_units(units: float, *, upper: bool = True) -> int:
    """Keep real fractions to the last step, ignoring only binary noise.
    Mirror pricing.ts boundUnits so 0.07 * 100 stays seven cents."""
    nearest = round(units)
    if abs(units - nearest) <= min(1e-7, units * math.ulp(1.0) * 4):
        return nearest
    return math.ceil(units) if upper else math.floor(units)


def decimal_usd(amount: float) -> Decimal:
    """Price arithmetic, before display rounding. Mirror decimalUsd.ts.

    Keep sub-millionth parts introduced by measured inputs. A product
    like 0.235 × 5 can land a binary step below its decimal price.
    """
    micros = amount * 1e6
    if math.isfinite(micros) and abs(micros) <= 2**53 - 1:
        nearest = round(micros)
        if abs(micros - nearest) <= min(1e-7, abs(micros) * math.ulp(1.0) * 4):
            return Decimal(nearest).scaleb(-6)
    return Decimal(str(amount))


def upper_micros(amount: float) -> float:
    """The six-place maximum an estimate sends to the browser."""
    if amount <= 0 or amount > CEILING_USD:
        return amount
    return _bound_units(amount * 1e6) / 1e6


def _usd_bound(amount: Any, *, upper: bool) -> str:
    value = _clamped(amount)
    if value < TINY_USD or value > CEILING_USD:
        return usd_amount(value)
    if value < 0.1:
        decimals = 1 - math.floor(math.log10(value))
        scale = 10 ** decimals
        rounded = _bound_units(value * scale, upper=upper) / scale
        if rounded < 0.1:
            return f"${rounded:.{decimals}f}".rstrip("0")
    return _chip_usd(_bound_units(value * 100, upper=upper))


def usd_upper(amount: Any) -> str:
    """A run estimate, rounded up after all multiplications. See formatUsdUpper."""
    return _usd_bound(amount, upper=True)


def usd_estimate(low: float, high: float) -> str:
    """The CLI's compact range, rounded outward like the canvas."""
    end = usd_upper(max(low, high))
    if low >= high:
        return end
    start = _usd_bound(low, upper=False)
    return end if start == end else f"{start}–{end.removeprefix('$')}"


def _chip_usd(cents: int, force_cents: bool = False) -> str:
    if force_cents or cents < 1000 or cents % 100:
        return _cents_text(cents)
    return f"${cents // 100:,}"


def chip_label(low: Any, high: Any, open_: bool) -> str:
    """"~$0.03", "Up to $0.43", "$0.05–0.43", "$0.07 + unpriced", "<$0.01",
    "~$0": the run chip's label for a list-price range. ``open_``: part of
    the run has no known price, so the total can be higher."""
    if isinstance(high, bool) or not isinstance(high, (int, float)) or not math.isfinite(high):
        return chip_label(low, _clamped(low), True)
    more = UNPRICED_SUFFIX if open_ else ""
    bottom = _clamped(low)
    top = max(_clamped(high), bottom)
    if top > CEILING_USD:
        return f"{OVER_CEILING}{more}"
    if top == 0:
        return f"$0{more}" if open_ else "~$0"
    if top < CHIP_FLOOR_USD:
        return f"{UNDER_A_CENT}{more}"
    end = _bound_units(top * 100)
    if bottom < CHIP_FLOOR_USD:
        return f"Up to {_chip_usd(end)}{more}"
    start = end if bottom == top else _bound_units(bottom * 100, upper=False)
    if start == end:
        amount = _chip_usd(end)
        return f"{amount}{more}" if open_ else f"~{amount}"
    cents = start < 1000 or start % 100 != 0 or end % 100 != 0
    return f"{_chip_usd(start, cents)}–{_chip_usd(end, cents)[1:]}{more}"

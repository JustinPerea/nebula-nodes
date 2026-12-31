"""What a saved node's move to another model does to its price.

``services/retired_nodes.py`` moves a node whose model was shut down. The person
didn't choose the new model, so a move that can cost more has to say so. Nothing
here is a list of dearer moves: ``data/move_prices.json`` holds the old and new
prices, and ``cost_sentence`` compares them for the node's own settings. A test
walks every move the app can make and fails on one with no entry.

This module imports only the standard library, like retired_nodes.py, which
model_pricing.py imports.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping

_PRICES = Path(__file__).resolve().parent.parent / "data" / "move_prices.json"
_PER = {"image": "an image", "second": "a second", "video": "a clip", "run": "a run", "minute": "a minute",
        "hour": "an hour"}

Range = tuple[float, float] | None


@lru_cache(maxsize=1)
def _moves() -> dict[tuple[str, str | None], list[dict[str, Any]]]:
    moves: dict[tuple[str, str | None], list[dict[str, Any]]] = {}
    for move in json.loads(_PRICES.read_text(encoding="utf-8"))["moves"]:
        for node in move["nodes"]:
            moves.setdefault((node, move["from"]), []).append(move)
    return moves


def move_entry(definition_id: str, old: str | None, new: Any = None) -> dict[str, Any] | None:
    """The prices for a move: ``old`` is the retired model value, None for a
    node retired whole. ``new`` picks the entry where one model moves to two
    (Seedance 1.5 Pro)."""
    entries = _moves().get((definition_id, old), [])
    return next((move for move in entries if move["to"] == new), entries[0] if entries else None)


def _text(value: Any) -> str:
    if isinstance(value, bool):
        return str(value).lower()
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _settings(params: Mapping[str, Any], defaults: Mapping[str, Any]) -> dict[str, str]:
    held = {key: value for key, value in params.items() if value is not None and value != ""}
    return {key: _text(value) for key, value in {**defaults, **held}.items()}


def _range(rows: list[dict[str, Any]], settings: Mapping[str, str]) -> Range:
    """The price of these settings, as (low, high). A setting whose value no row
    names (auto) leaves every row in, so the price is their span. None when a row
    it could be has no published price."""
    named: dict[str, set[str]] = {}
    for row in rows:
        for key, value in row["when"].items():
            named.setdefault(key, set()).update(map(_text, value if isinstance(value, list) else [value]))

    def fits(row: Mapping[str, Any]) -> bool:
        for key, value in row["when"].items():
            held = settings.get(key)
            if held in named[key] and held not in map(_text, value if isinstance(value, list) else [value]):
                return False
        return True

    bounds: list[float] = []
    for row in filter(fits, rows):
        price = row["price"]
        if price is None:
            return None
        bounds += price if isinstance(price, list) else [price]
    return (min(bounds), max(bounds)) if bounds else None


def _verdict(before: Range, after: Range) -> str:
    """"more", "may" (it can cost more, or nobody publishes a price) or "no"."""
    if before is None or after is None:
        return "may"
    slack = 1e-9
    if after[0] > before[1] + slack:
        return "more"
    return "may" if after[1] > before[1] + slack or after[0] > before[0] + slack else "no"


def _figure(value: float, digits: int) -> str:
    text = f"{value:.{digits}g}"
    if "e" in text:
        text = f"{value:.0f}"
    whole, _, part = text.partition(".")
    return f"${whole}" if not part and value >= 1 else f"${whole}.{part:0<2}"


def _money(price: tuple[float, float], digits: int) -> str:
    low, high = (_figure(value, digits) for value in price)
    return low if low == high else f"{low} to {high}"


def _pair(after: tuple[float, float], before: tuple[float, float]) -> tuple[str, str]:
    """Both prices, with a third digit only when two can't tell them apart."""
    short = _money(after, 2), _money(before, 2)
    return short if short[0] != short[1] else (_money(after, 3), _money(before, 3))


def _seconds(value: Any) -> float | None:
    try:
        return float(str(value).rstrip("s"))
    except ValueError:
        return None


def fal_sentence(move: Mapping[str, Any], before: Mapping[str, Any]) -> str | None:
    """What the move costs on a fal key, where fal charges differently from the
    maker. The saved node doesn't say which key it runs on, so the line names it."""
    fal = move.get("onFal")
    if fal is None or any(before.get(key) == value for key, value in fal["unless"].items()):
        return None
    now, was = _pair((fal["after"],) * 2, (fal["before"],) * 2)
    return f"With a fal key, a {fal['of']} costs more: {now} instead of {was}."


def cost_sentence(
    definition_id: str, old: str | None, before: Mapping[str, Any], after: Mapping[str, Any],
) -> str | None:
    """The cost of a move, for the line the person reads: None when it costs the
    same or less. ``before`` and ``after`` are the node's params on each side of
    the move."""
    move = move_entry(definition_id, old, after.get("model"))
    if move is None:
        return "It may cost more."
    why, unit = move.get("why"), move["unit"]
    if unit in ("tokens", "credits"):
        changed = {meter: _verdict((price, price), (move["after"][meter],) * 2)
                   for meter, price in move["before"].items()}
        if "more" not in changed.values():
            return f"It may cost more, because {why}." if why else fal_sentence(move, before)
        parts = []
        for meter, price in move["before"].items():
            now = move["after"][meter]
            if now == price:
                continue
            amounts = (f"${now:.2f} instead of ${price:.2f}" if unit == "tokens" else f"{now} instead of {price}")
            scale = "" if parts else " per million tokens" if unit == "tokens" else " credits"
            parts.append(f"its {meter} costs {'more' if now > price else 'less'} ({amounts}{scale})")
        text = " and ".join(parts)
        return f"{text[0].upper()}{text[1:]}."

    was = _range(move["before"], _settings(before, move.get("defaults", {})))
    now = _range(move["after"], _settings(after, move.get("new_defaults", move.get("defaults", {}))))
    verdict, longer = _verdict(was, now), ""
    if "seconds" in move:
        key, default = move["seconds"]
        old_seconds = _seconds(before.get(key) or default)
        new_seconds = _seconds(after.get(key) or default)
        if old_seconds and new_seconds and new_seconds > old_seconds:
            longer = f"each clip is now {new_seconds:g} seconds instead of {old_seconds:g}"
            if was and now:
                verdict = _verdict(tuple(rate * old_seconds for rate in was), tuple(rate * new_seconds for rate in now))
    if verdict == "no":
        return f"It may cost more, because {why}." if why else None
    start = "It costs more" if verdict == "more" else "It may cost more"
    if why:
        return f"{start}, because {why}."
    if was is None or now is None:
        return f"{start}. It now costs {_money(now, 2)} {_PER[unit]}." if now else f"{start}."
    if was == now:
        return f"{start}: {longer}."
    new, former = _pair(now, was)
    return f"{start}: {new} {_PER[unit]} instead of {former}{f', and {longer}' if longer else ''}."

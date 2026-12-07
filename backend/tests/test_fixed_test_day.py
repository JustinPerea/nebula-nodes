"""Tests read a fixed day for route retirement and retired-model migrations
(conftest.fixed_day_for_route_retirement), so a shutdown date passing can't change
what a test sees. These fail if that fixture is removed or stops covering one."""
from datetime import date
from pathlib import Path

from services import node_route, retired_nodes

FRONTEND_SETUP = Path(__file__).resolve().parents[2] / "frontend" / "tests" / "setup.ts"


def test_route_retirement_reads_the_fixed_day():
    assert node_route._today() == "2026-11-30"


def test_retired_model_migrations_read_the_fixed_day():
    assert retired_nodes._today() == date(2026, 11, 30)


def test_gpt_image_15_keeps_its_openai_route_on_the_fixed_day():
    # OpenAI retires gpt-image-1.5 on its API on 2026-12-01 (DIRECT_RETIRES).
    assert "gpt-image-1-5" in node_route.DIRECT_RETIRES
    assert node_route._today() < node_route.DIRECT_RETIRES["gpt-image-1-5"]["on"]


def test_the_frontend_tests_fix_the_same_day():
    # frontend/tests/setup.ts fixes lib/directRoute.ts todayIso() for tests that
    # keep the real clock; both sides read one day.
    assert f"'{node_route._today()}'" in FRONTEND_SETUP.read_text(encoding="utf-8")

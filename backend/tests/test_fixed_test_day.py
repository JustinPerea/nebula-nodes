"""Tests read a fixed day for route retirement and retired-model migrations
(conftest.fixed_day_for_route_retirement), so a shutdown date passing can't change
what a test sees. These fail if that fixture is removed or stops covering one."""
from datetime import date

from services import node_route, retired_nodes


def test_route_retirement_reads_the_fixed_day():
    assert node_route._today() == "2026-11-30"


def test_retired_model_migrations_read_the_fixed_day():
    assert retired_nodes._today() == date(2026, 11, 30)


def test_gpt_image_15_keeps_its_openai_route_on_the_fixed_day():
    # OpenAI retires gpt-image-1.5 on its API on 2026-12-01 (DIRECT_RETIRES).
    assert "gpt-image-1-5" in node_route.DIRECT_RETIRES
    assert node_route._today() < node_route.DIRECT_RETIRES["gpt-image-1-5"]["on"]

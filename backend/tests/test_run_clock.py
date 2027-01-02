"""Only the continuous counter advances while the host is suspended."""
from __future__ import annotations

import sys
import time
from types import SimpleNamespace

import pytest

from services.run_approvals import RunApprovals
from tests.test_canvas_proposals import api, runs  # noqa: F401
from tests.test_pending_nodes import pend  # noqa: F401
from tests.test_proposal_terms import _accept, _press, _read, offered  # noqa: F401
from tests.test_run_receipts import assert_stopped, canvas, graph, prepare, receipt, send  # noqa: F401


@pytest.fixture
def suspend(monkeypatch):
    seconds = 10_000.0
    if sys.platform == "win32":
        from services import run_clock

        monkeypatch.setattr(run_clock, "_interrupt_time", lambda: seconds)
    else:
        counter = time.CLOCK_MONOTONIC_RAW if sys.platform == "darwin" else time.CLOCK_BOOTTIME
        original = time.clock_gettime
        monkeypatch.setattr(time, "clock_gettime", lambda key: seconds if key == counter else original(key))

    def advance(duration):
        nonlocal seconds
        seconds += duration

    return advance


@pytest.mark.parametrize("prepared", [False, True])
def test_sleep_counts_before_the_first_post_and_before_start(canvas, suspend, prepared):
    with canvas.client.websocket_connect("/ws") as socket:
        clock = socket.receive_json()["runClock"]
    request = {**graph(canvas), "runReceipt": {**receipt(), "clock": clock}}
    if prepared:
        request = prepare(canvas, request)
    suspend(307)
    assert_stopped(canvas, send(canvas, request), "five minutes")


def test_sleep_also_expires_a_server_offer_without_a_tab(canvas, suspend):
    request = graph(canvas)
    offer = send(canvas, request).json()["detail"]
    assert offer["code"] == "run_cost_review_required"
    suspend(300)
    assert_stopped(canvas, send(canvas, {**request, "costReviewId": offer["reviewId"]}), "five minutes")


def test_accept_cannot_use_a_decision_from_before_sleep(api, offered, runs, suspend):
    view, _ = offered
    decision = _press(view)
    suspend(300)
    refused = _accept(api, view, decision)
    assert refused.status_code == 409 and "five minutes" in refused.text and not runs
    assert _read(api, view)["status"] == "open" and not api.approvals.open_list()


def test_sleep_in_the_queue_counts_from_the_same_pre_click_sample(api, offered, runs, suspend, monkeypatch):
    # Use the production queue clock in place of the proposal fixture's manual one.
    monkeypatch.setattr(api.main, "run_approvals", RunApprovals())
    view, _ = offered
    decision = _press(view)
    suspend(45)
    accepted = _accept(api, view, decision).json()
    suspend(254)
    assert api.main.run_approvals.peek(accepted["approvalId"])
    suspend(1)
    assert _read(api, view)["runStatus"] == "canceled" and not runs
    assert not api.main.run_approvals.open_list()


@pytest.mark.parametrize("platform,expected", [("darwin", 123), ("linux", 456)])
def test_unix_counts_suspend_with_the_host_specific_counter(platform, expected, monkeypatch):
    from services import run_clock

    monkeypatch.setattr(run_clock, "platform", platform)
    monkeypatch.setattr(run_clock, "time", SimpleNamespace(
        CLOCK_MONOTONIC_RAW=123, CLOCK_BOOTTIME=456, clock_gettime=lambda counter: counter))
    assert run_clock.elapsed() == expected


def test_windows_uses_interrupt_time_in_seconds_including_sleep(monkeypatch):
    import ctypes
    from services import run_clock

    ticks = 9_000_000_000_000

    def query(result):
        ctypes.cast(result, ctypes.POINTER(ctypes.c_ulonglong))[0] = ticks

    def library(name):
        assert name == "kernel32"
        return SimpleNamespace(QueryInterruptTimePrecise=query)

    monkeypatch.setattr(run_clock, "platform", "win32")
    monkeypatch.setattr(ctypes, "WinDLL", library, raising=False)
    run_clock._query_interrupt_time.cache_clear()
    try:
        start = run_clock.elapsed()
        ticks += 3_005_000_000
        assert run_clock.elapsed() - start == 300.5
    finally:
        run_clock._query_interrupt_time.cache_clear()

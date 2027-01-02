"""Elapsed seconds for run decisions, including suspend and hibernation.

Use a boot-relative counter. Changing the wall clock cannot buy more time.
Python's monotonic clock pauses during sleep on macOS and Linux.
"""
from __future__ import annotations

import ctypes
import time
from functools import cache
from sys import platform


@cache
def _query_interrupt_time():
    query = ctypes.WinDLL("kernel32").QueryInterruptTimePrecise
    query.argtypes = [ctypes.POINTER(ctypes.c_ulonglong)]
    query.restype = None
    return query


def _interrupt_time() -> float:
    ticks = ctypes.c_ulonglong()
    _query_interrupt_time()(ctypes.byref(ticks))
    return ticks.value / 10_000_000  # Windows reports 100 ns units.


def elapsed() -> float:
    if platform == "win32":
        return _interrupt_time()  # The unbiased variant excludes sleep.
    # Only on Darwin does MONOTONIC_RAW read mach_continuous_time.
    counter = time.CLOCK_MONOTONIC_RAW if platform == "darwin" else time.CLOCK_BOOTTIME
    return time.clock_gettime(counter)

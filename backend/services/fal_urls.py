"""Only send FAL's account key to HTTPS queue URLs controlled by FAL."""
from __future__ import annotations

import re

from execution.person_line import as_person_line

FAL_QUEUE_BASE = "https://queue.fal.run"
_PART = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}")
_QUEUE = re.compile(r"https://(?:[A-Za-z0-9][A-Za-z0-9-]{0,62}\.)+fal\.run/([^?#]+)")


def _valid_path(path: str) -> bool:
    return len(path) <= 1024 and all(_PART.fullmatch(part) for part in path.split("/"))


def fal_endpoint(value: object) -> str:
    if not isinstance(value, str) or "/" not in value or not _valid_path(value):
        raise as_person_line(ValueError(
            "Copy the full endpoint ID from the model page on FAL. Include the owner and model name."))
    return value


def fal_queue_url(value: object) -> str:
    match = _QUEUE.fullmatch(value) if isinstance(value, str) else None
    if not isinstance(value, str) or not match or not _valid_path(match[1]):
        raise as_person_line(RuntimeError(
            "FAL returned an invalid job link. Check the job in your FAL dashboard before retrying."))
    return value


def fal_request_base(endpoint_url: str, request_id: object) -> str:
    if not isinstance(request_id, str) or not _PART.fullmatch(request_id):
        raise as_person_line(RuntimeError(
            "FAL returned an invalid job ID. Check the job in your FAL dashboard before retrying."))
    return fal_queue_url(f"{endpoint_url}/requests/{request_id}")

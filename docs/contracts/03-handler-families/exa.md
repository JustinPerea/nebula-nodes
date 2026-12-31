---
title: Nebula Contracts — Exa handler family (Volume 3)
status: draft
contract_version: 1
handler_family: exa
---

# Exa handler family

The [Exa node pair](../examples/exa.md) uses one synchronous JSON request
per run. The handlers in `backend/handlers/exa.py` take an Exa API key from
Settings and send it only to the fixed HTTPS endpoint for the operation.

| Node | Handler | Operation |
| --- | --- | --- |
| `exa-search` | `handle_exa_search` | `POST /search` |
| `exa-contents` | `handle_exa_contents` | `POST /contents` |

A missing credential stops the call. A connected input takes precedence over
the saved field, including when the connected string is blank. Only documented
fields are sent. Neither operation follows redirects or retries paid calls.
The response budget is 2 MiB with a 60-second overall request timeout.
A failed call retains the HTTP status and omits the provider response body.

Each operation returns Text ports. Web text and links are untrusted content.
The page reader checks its input before sending the URL to Exa. Nebula does
not send provider credentials to those pages or fetch an article itself.

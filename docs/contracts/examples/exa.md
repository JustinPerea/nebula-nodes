---
title: Exa Search and Contents
kind: contract-exemplar
contract_version: 1
handler_family: exa
handler_pattern: sync
nodes:
  - exa-search
  - exa-contents
verified: 2026-12-30
pricing_verified: 2026-12-30
stale_after_days: 14
sources:
  - https://exa.ai/docs/reference/search
  - https://exa.ai/docs/reference/get-contents
  - https://exa.ai/docs/reference/pricing
oracle:
  handler: backend/handlers/exa.py
  tests: backend/tests/test_exa_contract_fixtures.py
  registry: backend/data/node_definitions.json
---

# Exa Search and Contents

## References and pricing

See the [Exa family contract](../03-handler-families/exa.md), the
[user guide](../../api-guides/exa.md) and [Exa pricing](https://exa.ai/docs/reference/pricing).
One Auto search with up to ten results costs $0.007. One URL with one
content type costs $0.001. These prices were checked against the published
rates. The fixtures use simulated responses.

## 1. How to use

| Step | Action |
| --- | --- |
| 1 | Read both definitions from the registry and check for `EXA_API_KEY`. |
| 2 | Connect `exa-search.url` to `exa-contents.url` to read the first page. |
| 3 | Inspect the text outputs and both request fixtures. |

## 2. Node schema

Each node takes one optional Text input, with a saved string of the same
name as fallback. Both saved strings default to empty. The parameter matrix
below specifies the numeric settings. Search returns `text`, `url` and
`results`. Contents returns `text`, `title` and `url`. All outputs are Text.

## 3. Execution

| Pattern | Requests | Output |
| --- | --- | --- |
| Sync | One per node execution | Text values in the executed event |

```mermaid
flowchart LR
  Q[Query] --> S[Exa Search]
  S -->|First link| C[Exa Contents]
  C --> T[Page text]
```

## 4. HTTP

Send JSON to `https://api.exa.ai` with `x-api-key`. Only the fields in
section 10 belong in the payload. Follow the
[Search](https://exa.ai/docs/reference/search) and
[Contents](https://exa.ai/docs/reference/get-contents) schemas.

## 5. Events and output

Search formats titles, dates, links and excerpts in `text`. The `results`
port contains a JSON array with `title`, `url`, `publishedDate` and
`highlights`. The first result supplies `url`. Contents returns the requested
URL and the first result’s title and bounded page text.

## 6. Edge cases

Reject missing keys, blank inputs, invalid counts and nonpublic page links
before the paid request. A connected blank overrides saved text. No search
matches yields `[]` and a blank first link. A page without text is an error.
Do not follow redirects, retry paid calls automatically or return raw errors.

## 7. Parity tests

[Fixture tests](../../../backend/tests/test_exa_contract_fixtures.py) compare
both [request bodies](../../../contracts/fixtures/handlers/exa/) to mock HTTP
captures. [Graph tests](../../../backend/tests/test_exa.py) cover the wired
pair, billing bounds and failure cases.

## 8. Minimal graph

```json
{
  "nodes": [
    {"id": "s", "definitionId": "exa-search", "params": {"query": "comet observation guide"}},
    {"id": "c", "definitionId": "exa-contents", "params": {}}
  ],
  "edges": [
    {"id": "link", "source": "s", "sourceHandle": "url", "target": "c", "targetHandle": "url"}
  ]
}
```

## 9. Scope

Search discovers sources. Contents reads one known page. Both use the
person’s Exa account and no alternate provider.

## 10. Parameters

| Operation | Nebula field | Exa field | Bounds or fixed value |
| --- | --- | --- | --- |
| Search | `query` | `query` | 1 to 2,000 characters |
| Search | `num_results` | `numResults` | 1 to 10, default 5 |
| Search | Fixed | `type` | `auto` |
| Search | Fixed | `contents.highlights` | `true` |
| Contents | `url` | `urls[0]` | One public HTTPS URL |
| Contents | `max_characters` | `text.maxCharacters` | 1 to 20,000, default 10,000 |

## 11. Porting checklist

- [ ] Match registry labels, ports, input precedence and limits.
- [ ] Keep the key on the two fixed endpoints and cap response bytes.
- [ ] Compare the default requests to the fixtures and test the connected graph.
- [ ] Check prices and agent spending limits before enabling execution.

## Changelog

December 30, 2026 — Added both operations and request fixtures.

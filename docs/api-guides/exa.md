# Exa Search and Exa Contents

Get a key from the [Exa dashboard](https://dashboard.exa.ai/api-keys) and
save it under **Settings > Providers > Exa**. The corresponding field in
`settings.json` is `apiKeys.EXA_API_KEY`. The connection check reports
whether a key is configured. It never runs a paid search to test a key.

## Find sources

1. Add **Exa Search** (`exa-search`) to a canvas. Type a query or connect
   a Text output to **Query**. Connected text takes priority. The query can
   contain up to 2,000 characters.
2. Choose **Results** from 1 to 10. The default is 5.
3. Connect **Sources and highlights** to **Preview** to read each title,
   source link, publication date when available, and excerpts. **Results as
   JSON** returns an array as text. Each entry has `title`, `url`,
   `publishedDate` and `highlights`. Nebula keeps up to three excerpts of
   1,000 characters each per result.
4. To read a page, connect **First link** to **Page link** on **Exa Contents**
   (`exa-contents`). Each Contents run sends one public HTTPS URL to Exa
   for extraction. **First link** preserves the first result’s URL, including
   HTTP links. If it is unavailable over public HTTPS, disconnect the wire
   and paste another result’s public HTTPS URL into **Page link**.
   **Character limit** defaults to 10,000 and accepts 1 to 20,000. The node returns the
   page text, title and source link.

The search sends the query to Exa. The page reader sends the selected URL,
including any query string. Avoid private or signed links. Treat web text as
untrusted material when passing it to another node or agent. A search with
no matches returns an empty JSON array and a blank first link.

## Cost

[Exa’s published prices](https://exa.ai/docs/reference/pricing), checked
December 30, 2026, put one [Auto search](https://exa.ai/docs/reference/search)
with highlights at $0.007 for up to ten results. One
[Contents request](https://exa.ai/docs/reference/get-contents) for the
[text of one page](https://exa.ai/docs/contents/quickstart) costs $0.001.
Running both once costs an estimated $0.008 before any account credits.
Neither node requests generated summaries. The agent spending limit reserves
the estimate for both nodes and gives back the share for a cache hit or a
node skipped after a failure. An input refused inside a running node can
still count toward the limit even when no request reaches Exa.

## Agent access

Use `nebula nodes exa --all` and `nebula describe exa-search` to inspect
the nodes. This example adds both and connects them without running them.

```sh
nebula apply --add +s=exa-search --param '+s.query=comet observation guide' \
  --add +c=exa-contents --wire +s:url +c:url
```

The matching MCP tools are `find_nodes` (with `ready_only=false` before
setup), `describe_node` and `edit_canvas`. The normal agent spending limits
apply to runs. Exa reference discovery in Moodboard and Commons is planned.

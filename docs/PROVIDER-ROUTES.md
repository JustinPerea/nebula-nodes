# Provider routes

One node per model. A model that more than one provider sells (FLUX 3 on BFL, fal, Replicate, OpenRouter and Krea) is **one node** with a `routes` table. The person picks the provider, or leaves it on Auto. Nothing else decides who bills.

```mermaid
flowchart TD
    run([Run the node]) --> plan{Krea route on<br/>the Krea plan?}
    plan -- yes --> PLAN[Run on the plan]
    plan -- no --> choice{_provider}
    choice -- "a route id" --> explicit[That route]
    choice -- auto --> first[First route, in table order,<br/>whose key is set<br/>and isn't plan-only]
    explicit --> ok{Key set, and the<br/>route takes these<br/>settings and inputs?}
    first --> ok
    ok -- yes --> go[Run on it]
    ok -- no --> stop[Stop before any spend.<br/>Say why, and which<br/>routes could run it]
```

- **Auto never moves.** If the route Auto lands on can't take a setting (a 4K resolution, a seventh reference image), the run stops and says which other routes could. It doesn't quietly try the next one. Who bills depends only on the choice and the keys.
- **Switching is the person's call.** An agent that wants another provider proposes it (`propose_change`). A direct edit of `_provider` is refused, the same as `_kreaAuth`.
- **Old nodes are untouched.** The ~72 dual-route nodes (a fal or Krea copy that also runs on the maker's API) keep their own `directRoute` rule, byte for byte. Only new nodes use `routes`.

## The nodes

The node library's provider line names every route in Auto order (`modelDiscovery.ts` `libraryProviderLine`): "BFL · fal · Replicate · OpenRouter · Krea".

| Node | Routes, in Auto order | Notes |
|---|---|---|
| `flux-3-1-image` FLUX 3.1 Image | `bfl` (maker), `krea` | Up to ten images including a mask. Both offer Quality and Fast. |
| `flux-3-1-video` FLUX 3.1 Video | `bfl` (maker), `krea` | A start frame or up to eight mixed references. Both providers [price video by the second](model-providers/bfl/flux-3-1.md), with a different rate for references. |
| `flux-3-image` FLUX 3 Image | `bfl` (maker), `fal`, `replicate`, `openrouter` | Up to 10 reference images on every route. fal takes no 1.5k or 9:21 (its `valueMap`); `grounding` is BFL and Replicate only, `enable_prompt_expansion` fal only. fal's price is `unconfirmed`. |
| `flux-3-image-klein` FLUX 3 Image Klein | `bfl` (maker), `openrouter` | `steps` and `output_format` on BFL only; OpenRouter takes no seed. fal's Klein endpoints are left out. |
| `flux-3-image-klein-base` FLUX 3 Image Klein Base | `fal` | BFL's API doesn't serve Klein Base, so the node is fal-only (`apiProvider: fal`). Price `unconfirmed`. |
| `flux-3-video` FLUX 3 Video | `bfl` (maker), `fal`, `replicate`, `openrouter`, `krea` (API token or plan) | Text, start/end image, keyframes (up to 10 images in all with the start and end image, the cap BFL, fal and Replicate share), or a start video to continue. `draft` on BFL, fal (its `/draft` endpoints) and Replicate. A continuation runs 5-15 s on BFL. OpenRouter takes no keyframes, start video or draft, and frames only as public URLs; Krea takes hd and fhd, no keyframes or draft. Priced by `(mode)`. Replaces `krea-video-black-forest-labs-flux-3-video`. |
| `flux-video-edit` FLUX Video Edit [fast] | `bfl` (maker), `fal`, `krea` (API token or plan) | Prompt plus the clip to edit. Priced per second of the source clip, so unpriced until the run; Krea has no list price. Replaces `krea-video-black-forest-labs-flux-video-edit`. |
| `flux-video-upscale` FLUX Video Upscale | `bfl` (maker), `fal`, `replicate`, `krea` (API token or plan) | `creativity` (precise/creative) and `upscale_factor` 1.5-3; optional prompt. Priced by the output's megapixel-seconds or tier, so unpriced until the run. Replaces `krea-enhance-black-forest-labs-flux-video-upscale`. |
| `flux-2-pro` FLUX.2 | `bfl` (maker), `fal` | `model` picks the endpoint on both routes: FLUX.2 [pro], [max], [flex], [klein] 9B and [klein] 4B on both, fal's FLUX 2 Flash on fal only. The option labels are the providers' own names (BFL's, and fal's for Flash; 2026-10-16), the values unchanged. Param names are fal's (the node ran on fal before); BFL gets `width`/`height` from the preset, integer `safety_tolerance`, `steps`/`guidance` (shown on Flex only; a hidden value left from Flex isn't sent). Each route's `accepts` lists its models, so a `model` outside them (`"MAX"`) stops instead of running Pro. `enable_safety_checker` is fal's own. fal's Flash and Klein prices are `unconfirmed` row by row. Was a fal-only handler; saved graphs make the same fal requests (`test_flux2_nodes.py`), except that Flash no longer sends `safety_tolerance` (`APPROVED_LEGACY_DELTA`, PR 5). |
| `omnihuman-1-5` OmniHuman 1.5 | `fal`, `replicate` | `fast_mode` (fal sends it as `turbo_mode`), `resolution` (fal only), `seed` (Replicate only). Inputs `image`, `audio` (both required), optional `prompt`. Priced per second of the audio's length (fal $0.16, Replicate $0.16), so unpriced until the audio is measured. No maker route yet (BytePlus signs Vision AI calls with an access key and secret). |
| `omnihuman-2` OmniHuman 2.0 | `fal` | Same ports, no settings. fal $0.105 per second of audio (4 to 300 s). Replicate doesn't host it. |
| `kling-v4-image` Kling 4 Image | `fal`, `krea` | Text or up to ten references. Both providers [charge per image and per reference](model-providers/fal/kling-4.md). |
| `kling-v4` Kling 4 | `fal`, `krea` | HDR requires 1080p or 4K. Middle frames require fal. |
| `kling-v4-flash` Kling 4 Flash | `fal`, `krea` | 720p, including video edits. Video input changes the billing formula on both providers. |
| `kling-v4-5-preview` Kling 4.5 Preview | `fal`, `krea` | Connect a draft ID alone to finish at 1080p on the original account. |
| `ideogram-4-6`, `ideogram-4-6-precise`, `ideogram-4-6-layerize` | `ideogram` (maker), `krea` | Precise Edit inverts the black edit mask on Krea. Layerize gives local PNGs in paint order. |
| `ideogram-4-6-remix` | `ideogram` (maker) | Extra references change the price. Ideogram saves the source to the account. |
| `happy-wan` and `happy-wan-prime` | `fal`, `krea` | Edits and extensions use the first connected video as their source. Video inputs also count toward the bill. |
| `kling-ai-avatar-v2` Kling AI Avatar v2 | `fal`, `replicate` | `mode` std/pro (fal picks `.../ai-avatar/v2/standard` or `/pro` from it). Same ports. fal $0.0562 / $0.115 and Replicate $0.056 / $0.11 per second of video, priced at the audio's length plus one second (the video runs a little longer than the audio). No maker route yet (Kling's own API needs a Kling key Nebula has no field for). |
| `krea-3` Krea 3 | `krea` (maker, API token or plan), `fal` | Up to 8 reference images. Krea's options (`thinking_mode`, `resolution`, `aspect_ratio`, `regional_edit`) and fal's (`model`, `reasoning_level`, `image_size`, ...) are each route's own; only `seed` is shared. |
| `speridlabs-idol` Idol | `hf-space` (maker; `HF_TOKEN` required, with its own `missingKeyLine`) | One image to a Gaussian splat on Speridlabs' Hugging Face Space, returned as World v2 with a PLY splat. $0 (ZeroGPU, on the person's own allowance). The token is required because the Space likely asks for 180 s a run, more than the 2-minute anonymous allowance (GM, PR #203 r4; to be confirmed on the first live run. A switch back to keyless if it's 120 s takes the route keys, new keyless copy ruled first, the tests that pin the keyed state and the regenerated tables: [idol.md](model-providers/speridlabs/idol.md#switching-back-to-keyless)). No `randomize` setting: the run cache would replay a random seed. See [model-providers/speridlabs/idol.md](model-providers/speridlabs/idol.md). |

The three Krea FLUX nodes the catalog generated before are now the `krea` routes of these nodes: `scripts/sync-krea-catalog.py` `FOLDED` (see Adding a route-table node). Saved graphs that still name the old ids load as the new nodes (below).

### Saved graphs with the old Krea nodes

`services/retired_nodes.py` `MERGED` maps each old id to its new node, and every way a graph comes in (`/api/graph/import`, clusters, proposals, restore bundles, project snapshots, the boot state file) runs `migrate_graph` before staging:

```mermaid
flowchart LR
  old["Flux 3 Video (Krea)<br/>prompt typed, 1080p, _kreaAuth: mcp"] -->|migrate_node| new["FLUX 3 Video<br/>_provider: krea, _kreaAuth: mcp, resolution: fhd"]
  old -->|typed prompt, port unwired| input["Text Input"] -->|prompt| new
  old -.->|All videos / All artifacts / Job edge| dropped["dropped, with a load warning"]
```

- The node is set to the Krea route with its `_kreaAuth` kept, so the same account pays the same way. Values the new node spells differently are renamed (`720p`→`hd`, `1080p`→`fhd`, creativity `precise`/`creative`→`0`/`1`); anything else is kept, and the run stops before billing if Krea can't take it.
- Ports keep their ids except Upscale's `video_url`, now `video`.
- A prompt or media URL typed on the old node, with nothing wired to that port, moves to a Text, Image or Video Input node wired to it. The new nodes read these only from ports.
- A renamed node keeps its title. An agent may load one on the API token but not on the plan, the same rule as before.
- Create presets (styles) saved on an old node read as the new one (`services/preset_store.py` runs `migrate_node` on every read), so applying one switches Create to the new node on the Krea route with the saved `_kreaAuth`. Create never spreads a preset's params over a model the catalog doesn't have, and a style-only preset (no model) never changes `_provider` or `_kreaAuth` (`lib/applyPreset.ts`).
- Per-model agent spend limits under an old id apply to the new node; where both are set, the lower holds (`agent_spend._fold_models`).
- Tests: `test_retired_nodes.py` (the map, each node, `migrate_graph`, and `fixtures/krea_flux_folded.nebula` through import, project open, restore and the state file).

## The switcher

Check the [file access notice](PROVIDER-FILES.md) by the active provider
before running a node. On Auto, it follows the provider the node will use.

```mermaid
flowchart LR
    chip["Card chip<br/>Auto · BFL"] --> menu
    inspector["Inspector<br/>Provider section"] --> menu
    pill["Create pill"] --> menu
    menu["One menu:<br/>Auto · runs on X<br/>one row per route<br/>(Krea: API balance + plan)"] -- a person's pick --> snap["Write _provider (+ _kreaAuth),<br/>snap values the route lacks,<br/>note on the card"]
    keys["Keys change, a shared graph,<br/>an import"] --> keep["Values kept.<br/>Chip turns accent,<br/>menu offers the routes<br/>that take the recipe"]
```

- **Where.** A route-table node (`routeSwitch`, lib/directRoute.ts) shows `components/nodes/ProviderSwitcher.tsx` three ways: the first section of the Inspector, a chip next to the id chip on the card (it replaces the missing-key badge, and turns accent with a warning glyph when the run can't start), and a pill in Create Studio. Older dual-route nodes never show it.
- **Rows.** `Auto · runs on Black Forest Labs`, or `Auto · fal.ai doesn’t take “Resolution” set to 1.5k` with one-click switches to the keyed routes that take the recipe. Then one row per route: provider, `Key set` or `Add key →` (opens Settings → Providers at that key), the price at the current settings (`*` when the route's price entry says `unconfirmed`, `-` when there's no list price, the route can't take the settings, or it bills the Krea plan) and a note when the route can't take them ("Doesn’t take “Resolution” set to 1.5k.", curly, GM PR #203 r32), or else the route's own `note` on its API row. A Krea route that can bill the plan shows two rows, `Krea · API balance` and `Krea · plan` (`Sign in` when signed out); each writes `_provider` and `_kreaAuth`.
- **Per-provider options.** The Inspector and the pills list only the shown route's options (`routeParamDefinitions` / `route_param_definitions`): an enum cut to the values the route takes (its `valueMap`, `accepts` and `rejects`), a number range narrowed to its `accepts`, and other routes' own params left out. Shown route: the chosen one; under Auto, the route Auto lands on with the current keys; with no key, the maker's (`shownRouteId` / `shown_route_id`). A saved value off the list stays and reads "(not on fal.ai)". `rejectsWhen` combinations stay a run-time block. A setting the route doesn't offer (its `paramVisibleWhen`, see [Hidden settings](#hidden-settings-paramvisiblewhen)) has no row there at all.
- **A click snaps, nothing else does.** Picking a provider moves each saved value the new route doesn't take to its closest one there (an enum's nearest option by list order, a tie going up: 1.5k → 2k; a number clamped into range; else the default), and the card shows one dismissible line ("1.5k isn't on fal.ai: set to 2k"). Another route's own setting that the new route refuses and has no control for goes back to its default ("Draft (fast preview) isn't on Krea: turned off"), so a click never lands on a stop the person can't fix there. A route change without a click (a key added or removed, a shared graph, an import) keeps every value; the run stops before billing and the switcher offers the routes that take it. The `.nebula` import summary names nodes set to a provider you have no key for.
- **Saving** accepts any route's params and values, since they stay flat in `node.params`; `route_block` decides at run time.
- **Agents and the CLI** see exactly what the card shows, from the same per-route function (`route_param_definitions`, pinned to `routeParamDefinitions` by `route_tables.json`):
  - **describe_node** route rows carry each route's `params` as it offers them: an always-hidden setting is absent, a conditional one has `onlyWhen` (its own `visibleWhen` merged with the route's `paramVisibleWhen`), and `hides` says it in the card's words (`route_hides`: "no Seed", "Safety only with Model FLUX.2 [pro], FLUX.2 [max] or FLUX.2 [flex]"). Plus `price`, `priceUnconfirmed`, `note` and `block`. The MCP tool description and server instructions describe this shape; `_provider` changes are proposed, never edited.
  - **fixes.** Where an agent gets a route stop as data (a proposal's cost entry, `canvas_proposals.cost_for`), the `fixes` of a hidden-setting stop come with it. A run's error carries the fix sentence in its message.
  - **`nebula info`** prints, under each route, what it takes that the PARAMS list doesn't say and one line for what it hides (`route_hides`).
  - **docs/MODEL_REFERENCE.md** has one settings table per provider (key, type, default, every value the route takes or its narrowed range, and "Shown when"), generated from `route_tables.json` `routeParams`, so run `generate-route-tables.py` before `generate-model-reference.mjs`.
  - `test_route_agent_surfaces.py` checks that the three agree for every route-table node and route (keys, values, ranges, conditions), and `test_agent_knowledge_size.py` keeps each file the in-app Claude copies (`agent_knowledge.KNOWLEDGE_PATHS`) under 85% of its 512 KiB cap, since a file over it fails every turn.

## Where it lives

| Piece | Backend | Frontend |
|---|---|---|
| The route table, Auto, blocks, messages | `backend/services/node_route.py` | `frontend/src/lib/directRoute.ts` |
| Running a route | `backend/execution/maker_routes.py` `multi_route`, clients in `backend/execution/route_clients.py` | |
| A fal node whose Model setting picks between fal endpoints | `backend/execution/fal_model_routes.py` `PLANNERS` | |
| Preflight (fail before spend) | `backend/execution/engine.py` `validate_graph` | |
| Prices | `backend/services/model_pricing.py` `estimate_routes`, `route_price_key` | `frontend/src/lib/pricing.ts` `estimateRoutes`, `frontend/src/lib/runScope.ts` |
| Readiness | `backend/services/node_readiness.py` `instance_access`, `keys_needed` | `frontend/src/lib/kreaConnection.ts` `ownKeyStatus` |
| Who may change billing | `backend/main.py` `_billing_choice`, `_refuse_agent_billing_change`, `_check_provider` | `frontend/src/lib/billingParams.ts` |
| Agents and CLI | `describe_node` / `find_nodes` in `main.py`, `backend/cli/formatter.py` | |
| Per-route options | `node_route.route_param_definitions`, `shown_route_id` | `directRoute.ts` `routeParamDefinitions`, `shownRouteId` |
| The switcher | | `components/nodes/ProviderSwitcher.tsx`, `lib/providerSwitch.ts`, `store/providerNoteStore.ts`, `styles/provider-switcher.css` |

The Python and TypeScript twins behave the same. Shared fixtures keep them honest (see Tests).

## A route table

A route-table node keeps its usual fields (`apiProvider` is the maker, `envKeyName` is every route's keys in order) and adds:

- `params`: the hidden `_provider` choice (`auto` plus each route id), and `_kreaAuth` when a Krea route exists.
- `sharedParams`: the settings every route takes.
- `routes`: the table, in Auto order. Each route:

| Field | What it says |
|---|---|
| `id` | What `_provider` names. Usually the provider; two routes on one provider need different ids. |
| `provider` | Who bills: a `KEY_PROVIDERS` value (`bfl`, `fal`, `replicate`, `openrouter`, `krea`, ...). |
| `maker` | `true` on the model maker's own API. At most one. |
| `keys` | Any one of these keys runs it. `[]` on a keyless route. |
| `optionalKeys` | A keyless route: it runs with no key, and uses the first of these that is set. See [Keyless routes](#keyless-routes). |
| `plan` | Krea only: `optional` (API token or the Krea plan, by `_kreaAuth`) or `only` (plan only; Auto skips it). |
| `handler` | Which client runs it (`bfl`, `fal`, `replicate-model`, `openrouter-images`, `openrouter-videos`, `krea`, `hf-space`). |
| `endpoint`, `endpointWhen` | The provider's model or path, and an override when settings match (`{"images": "(set)"}` for an edit endpoint once images are wired). |
| `params` | Settings only this route takes. |
| `rename`, `valueMap` | Our spelling to the provider's: a param name, or a value (`1k` to `1K`). A `valueMap` also says which values the route takes. |
| `paramVisibleWhen` | The route's own and shared settings it doesn't always offer: `false` (never: OpenRouter's FLUX 3 Image Klein has no seed) or `{controller: [values]}` (only then: fal's FLUX.2 offers `safety_tolerance` on `pro`, `max`, `flex`). See [Hidden settings](#hidden-settings-paramvisiblewhen). |
| `rules` | `accepts`, `rejects`, `rejectsWhen`, `blockedBy`, `size` (the `directRoute` grammar), plus `ports: {"images": {"max": 4}}` for how many inputs a port may carry. An entry with `of` caps several ports together, its key naming the group and `label` how messages say it: FLUX 3 Video's `"frames": {"max": 10, "of": ["start_image", "keyframes", "end_image"]}` on BFL, fal and Replicate (`port_limit_count` / `portLimitCount`). |
| `pricing` | The key its price is under in `model_pricing.json` (default: its `id`). |
| `note` | One line for the person, shown under the route's API row in the switcher (for example, a preview or access note); a "Doesn’t take …" note replaces it. |
| `missingKeyLine` | The route's own sentence when its key isn't set, replacing the generic "needs X" line. See [A route's own missing-key line](#a-routes-own-missing-key-line). |

`node_route.routes_problems` and `scripts/check-node-contracts.mjs` both check this shape.

### Keyless routes

A maker's free endpoint can run with no key while a key still changes how it
runs (a Hugging Face token gives a Space run the person's own ZeroGPU quota
instead of the anonymous one). Such a route says `keys: []` and
`optionalKeys: ["HF_TOKEN"]`. No shipped node uses one today: Idol was keyless
until GM's r4 ruling made its token required, and its switch back is this
shape (`test_route_agent_surfaces.py` `_keyless_idol` keeps it tested).

- `is_keyless` / `isKeylessRoute`: a route that declares `optionalKeys` (even
  `[]`). It counts as runnable with no key set (`_can_run_keyed` /
  `canRunKeyed`), so Auto lands on it, and a route that needs a key names it
  among its alternatives. Auto takes the first route whose key is set, or a
  keyless one (`providerNote` in `describe_node`, the ROUTES header in
  `nebula info`).
- `Route.key` is the first optional key that is set, or `null`
  (`route_key` / `routeKey`). The client reads the key from `api_keys` itself.
- An optional key is not in `envKeyName`: the node reads as free
  (`node_readiness.instance_access` is `free` without it and `key` with it),
  the card shows no missing-key mark, and the switcher's key cell is empty
  without the key (keyState `none`) and shows the green dot and "Connected"
  with it. Readiness names it with a muted "Optional" (`connectionNote`).
- On an anonymous run, `called_provider` still names the provider (its first
  optional key's), so a failure line says "Hugging Face" rather than nothing.
- Agents see it: `describe_node` gives a keyless route `optionalKeys: [{key,
  set}]`, `nebula info` prints `none (optional HF_TOKEN)`, `nebula keys`
  counts the nodes that run without it ("optional: 1 node runs without it"),
  and a sourced $0 price reads `free` in `find_nodes` and `start_here`.
- `routes_problems` refuses `optionalKeys` beside non-empty `keys`, a name
  Settings doesn't store (`KEY_PROVIDERS`), and a keyless route that bills a
  plan. The key-coverage checks (`settings.example.json`, provider health)
  count optional keys as used.

### A route's own missing-key line

A keyed route can carry `missingKeyLine`, one sentence for the person when its
key isn't set (Idol: "You can run Idol after you add your Hugging Face token
in Settings.", GM PR #203 r4). With it:

- Once Settings have loaded, the canvas locks every Run that would run the
  node (`lib/runKeyLock.ts`, `directRoute.routeMissingKeyLine`; GM PR #203
  r6): Run on it or on a node it feeds (selection toolbar, Inspector, context
  menu) with the line as the reason; the toolbar's Run for the whole canvas
  with "You can run this canvas after you add your … in Settings."; a
  proposal's Accept with "You can accept this after you add your … in
  Settings.". Each is `aria-disabled` (focusable, its tooltip kept, the line
  as its accessible description, the not-allowed cursor), never natively
  disabled. Cmd+Enter, the palette's Run graph and every other run path send
  nothing and show the line as a neutral notice.
- The engine's preflight and `maker_routes` refuse the run with it before any
  request (`node_route.missing_key_line_for`, used by
  `route_unavailable_message` and `route_unavailable_line`), so agent and CLI
  runs get the same refusal. `/api/quick` (`nebula quick`) checks the route
  before the spend check and answers 400 "Nothing ran, so nothing was spent."
  followed by the line.
- It applies only when the route is missing its key and nothing else blocks
  it. With Auto and no key set, it applies when every runnable route has
  one, so a node with another route keeps the usual "add a key or choose
  another provider" message.
- `routes_problems` and `check-node-contracts.mjs` require it to be a
  non-empty string, on a route that has keys.

The `hf-space` handler is exempt from the rule that a route's provider is its
key's provider: the Space's maker (Speridlabs) bills, but the key is the
person's Hugging Face token.

## Hidden settings (paramVisibleWhen)

Added in PR 5 (2026-10-16). A provider that has no field for a setting doesn't show it, doesn't send it, and says so when a saved value would matter.

```mermaid
flowchart TD
    saved["A saved setting P<br/>the route R doesn't show"] --> def{"P at its default<br/>(or unset)?"}
    def -- yes --> ignore["Ignored, not sent"]
    def -- no --> other{"A keyed or unkeyed route R'<br/>shows P with these values<br/>and could run them?"}
    other -- no --> ignore
    other -- yes --> stop["R stops before billing:<br/>it doesn't offer P<br/>fix: reset P · or switch to R'"]
```

- **Declare, don't drop.** `paramVisibleWhen` on the route is ANDed onto each param's own `visibleWhen` (`merge_visible_when` / `mergeVisibleWhen`): controllers unioned, shared ones intersected. `false` removes the param from the route (`route_param_definitions` / `routeParamDefinitions` and `route_param_keys`). Client drop lists that only mirrored what a provider lacks are gone (`FAL_DRAFT_DROPS`, the FLUX.2 Klein and Flex-only drops); `FAL_ENDPOINT_DROPS` keeps `model`, which only picks the path.
- **One predicate.** `param_shown` / `paramShown` decides what the Inspector, Create's pills, the sent body and rule H read. A controller only another route takes counts as absent. `route_sent_keys` / `routeSentKeys` is the route's params less the hidden ones, and `maker_routes.multi_route` filters by it before `translate_params`. Nodes without `routes` are unchanged: their sent keys are `route_param_keys`.
- **Rule H** (`hidden_stops`, `hidden_block` / `hiddenStops`, `hiddenBlock`, run by `route_block` after the route's own rules). A hidden setting with a non-default value stops the route only when another route shows it with these values and that route wouldn't itself stop, one level down, on a setting that hides this one on the first route. So a Draft on fal at Full HD runs at 720p (OpenRouter would stop on the Draft that hides Resolution on fal), a saved Draft on OpenRouter resolves to "BFL would honor it" instead of looping, and two routes that each hide a value the other takes both stop, each with its own reset. Otherwise it is ignored. The route's rules read a hidden listed setting at its default (`_shown_rules_block`), so a value nobody sends can't trip a rule. The block is `reason: "hidden"` with `on` naming the honoring route and `when` the condition that hides it.
- **Messages and fixes.** "FLUX.2 can't run on fal.ai: it doesn't offer Safety 3 with Model FLUX.2 [klein] 4B. Set Safety back to 2, or switch provider. Black Forest Labs can take it." A boolean default reads "Turn Draft (fast preview) off"; no default reads "Clear Seed". When the honoring route has no key: "(add its key in Settings > Providers)". `route_unavailable` carries `fixes` (always present, `[{param, value}]` with `value` null = clear, empty unless the block is hidden), and the TS `RouteUnavailable` and switcher state carry the same. The row's text comes from `fixLabel` ("Set Safety back to 2"), and `applyFix` writes it.
- **A click clears what the new route hides.** `snapForRoute` / `snap_for_route` skips hidden settings when snapping values, then resets each hidden stop to its default with a note ("Safety 5 (Permissive) isn't on fal.ai with FLUX.2 [klein] 9B: back to 2", "Seed isn't on OpenRouter: cleared"). `snapHidden` / `snap_hidden` does the same after a person's edit, in the Inspector field or a Create pill (Pro → Klein 9B on fal with Safety 5), and the note goes on the card (`providerNoteStore`) or under the pills. Without a click (a key change, an import) values are kept and the run stops with the fix.
- **The switcher under a stop.** A hidden stop's row reads "Doesn’t take “Safety”.", the Auto row "Auto · fal.ai doesn’t take “Safety”". Under the rows, one line holds the fix rows ("Set Safety back to 2", "Clear Seed", `applyFix`, a plain edit with no note) and then the switch rows ("Switch to Black Forest Labs"), in the Inspector, on the card chip and on Create's pill alike.
- **Checks.** `routes_problems` (`_visible_when_problems`) and `check-node-contracts.mjs` (`validateParamVisibleWhen`) refuse a condition on a param the route doesn't list, a controller that is the param itself or never offered, `(set)`/`(unset)` (visibility never reads ports) and values that aren't the controller's options. `_hideable_problems` and `validateHideable` refuse an `endpointWhen` key the route can hide (a hidden value is never sent, so it can't pick the endpoint or the price row either) and visibility conditions that go in a circle. `price_row_problems` (from `model_pricing.validate_pricing`) and `validateHiddenPrices` refuse a price row, a matching price extra or a `multiplyBy` param that reads a setting the route hides with the values that row matches.
- **Legacy `directRoute` nodes** are untouched: no `paramVisibleWhen`, no rule H, the first 147 route cases unchanged.

## What a run sees

- `select_route` returns a `Route`: `kind` (`plan`, `direct` for the maker, `fallback` for any other route, `unset` when it can't run), `provider`, `key`, plus `routeId`, `block` and `missing` on route-table nodes.
- `route_unavailable` explains an `unset` run: `{routeId, missing, block, alternatives, fixes, message}`. The same `message` shows on the node, in the run error, in the preflight and in the run estimate.
- Wired inputs count. A port rule reads how many inputs arrive, under the reserved `"(wired ports)"` key that `with_wired_blockers` adds. The router and the cache key count items (`filled_counts`: a list counts its length, which is what the provider gets). The preflight, the estimate and the switcher count edges, all that is known before upstream nodes run. So one edge bringing a list of six images to a route that takes four passes the preflight and stops in the router, before that provider is called.
- The Krea plan is decided from the same routed values (`with_wired_blockers`), so a wired input that blocks or unblocks the plan route changes the preflight's sign-in check, the estimate's plan runs and the spend gate the same way it changes the router.
- The cache key names the route that ran: `direct:bfl`, `fallback:replicate`, `plan:krea`, so a result from one provider never replays as another's.
- A route with `sendDefaults: true` fills omitted settings from the definition before filtering and translating. This keeps sparse CLI and MCP recipes at their displayed price when the provider would otherwise choose a size or duration. Existing routes keep their original omissions.
- The handler gets only the route's own settings that it shows with these values (`route_sent_keys`), renamed and value-mapped (`translate_params`). A Krea route also gets `_kreaAuth` for how this run bills.

## Route clients

`backend/execution/route_clients.py` `ROUTE_CLIENTS` has one client per `handler`. The router hands each one the route's own params, already renamed and value-mapped, the run's inputs and keys, the route spec, and the `endpoint` it picked from `endpointWhen`. It picks the endpoint from our names and the wired ports, before translation. The client does the structural part a table can't say:

| `handler` | Calls | Wired media | Notes |
|---|---|---|---|
| `ideogram` | `handlers/ideogram_46.py` on the four v2 routes | Multipart image, mask and reference files | One output per run. Layerize saves the background and all PNG layers with their coordinates. |
| `bfl` | `handlers/bfl.py` `run_task` on the route's path (`/v1/flux-3-image` and so on; FLUX.2's five in `BFL_FLUX2_PATHS`, text only, `image_size` spread to `width`/`height` and filled from the default when unsaved, since BFL documents none) | `images` → `images`; a video's `start_image` + `keyframes` + `end_image` → `keyframes` (`mode: i2v`), `start_video` → `start_video` (`mode: v2v`), nothing → `mode: t2v`; video edit `video`, upscale `input_video` | URLs pass through, local outputs go as data URIs. No cancel (BFL has none). |
| `fal` | `handle_fal_universal` on the endpoint id | by the endpoint's last segment: `edit-image` `image_urls`, `image-to-video` `image_url`, `first-last-frame-to-video` `start_image_url`/`end_image_url`, `keyframes-to-video` `keyframes[{image_url, frame_index}]` (spread evenly over `duration` × 24 frames), `extend-video`/`edit-video` `video_url`; or by the whole id where a last segment is ambiguous: `blackforestlabs/flux-video-upscale` `video` → `video_url`, `krea/v3/edit` `images` → `image_urls` | fal forwards every param, so its copy holds only the route's params, the media fields and `endpoint_id`. `draft` only picks a `/draft` endpoint and is never sent (`FAL_ENDPOINT_SWITCHES`), and a draft sends no `resolution` (the route's `paramVisibleWhen`, through `route_sent_keys`; drafts are 720p). `FAL_ENDPOINT_DROPS` removes only `model` on the six FLUX.2 endpoints (it picks the path); what an endpoint doesn't offer is declared on the route, not dropped here. Polls up to 10 minutes, 30 for a video (`FAL_VIDEO_POLLS`). Cancel: fal's queue cancel, on a stop and when the polls run out. |
| `replicate-model` | `handlers/replicate_model.py` `run_model`: `POST /v1/models/{owner}/{name}/predictions` | `images` (and a video's frames, in order) → `images`, `start_video` → `start_video`; a model whose one input is a source video takes it under its own field (`REPLICATE_SOURCE_VIDEO`: `black-forest-labs/flux-video-upscale` `video` → `input_video`, prompt optional) | Local files go up through `POST /v1/files` first. The output is saved as the node's port type, fetched with the token only from `replicate.delivery`. Cancel: `POST /v1/predictions/{id}/cancel`. |
| `openrouter-images` | `handlers/openrouter_media.py`: `POST /api/v1/images` | `images` → `input_references` | Params outside the documented request fields go under `provider.options[<owner slug>]` (FLUX: `safety_tolerance`). Saves `data[0].b64_json`. |
| `openrouter-videos` | `POST /api/v1/videos`, poll `GET /api/v1/videos/{id}`, download `unsigned_urls[0]` | `start_image`/`end_image` → `frame_images` (`first_frame`/`last_frame`) | A source video isn't sent: its request shape isn't documented. Frames go only as public http(s) URLs: OpenRouter documents data URLs for `/images` references but not for `/videos` `frame_images`, so a local output wired to a frame stops before any request and points to another provider. No cancel (OpenRouter has none for video). |
| `hf-space` | The Space's module in `HF_SPACE_HANDLERS` (`speridlabs/idol`: `handlers/speridlabs_idol.py` `run_idol`): the Gradio queue (`/gradio_api/upload`, `/gradio_api/call/run`, its event stream, `/gradio_api/file=`) | `image` → the first `/run` input (read by Nebula through `load_media`, then uploaded under a neutral name) | Idol's needs `HF_TOKEN`; a keyless Space route would send it when set. Checks the Space's stage on the Hub and its `/gradio_api/info` signature before calling; the token goes only to `huggingface.co` (`Authorization`) and `speridlabs-idol.hf.space` (`X-HF-Authorization`, which Hugging Face's proxy strips), not any `*.hf.space`: anyone can make a Space. Gradio's `/call` has no cancel: a stop ends Nebula's wait only. |
| `krea` | `handlers/krea_gateway.py` `handle_krea_catalog`: the catalog model the `endpoint` names (a catalog key, or the `/generate/...` path one entry serves) | by name: Krea's request fields are its port ids, except where the catalog entry's `portFields` names another (`krea_inputs`: Krea 3 `images` → `image_urls`, FLUX Video Upscale `video` → `video_url`) | Bills by the `_kreaAuth` the router sets. The plan runs through the same account path as every Krea node. |

- **Nothing is dropped.** A wired input the chosen endpoint can't take stops the run before any request, and so does a recipe the provider can't express (a video and images together). An end image with no start image or keyframes before it stops on video routes that require an opening frame (`route_clients.refuse_end_alone`). Happy-Wan accepts a closing frame alone. Each error says what to disconnect or that another provider would take it.
- **Output.** The result lands on the node's own output port, typed by that port.
- **Request shapes are pinned.** `backend/tests/fixtures/provider_schemas/` holds each provider's request schema, with source and verification dates in the individual files (OpenRouter's is hand-written from its parameter tables; it publishes none). `tests/test_route_clients.py` checks every body against them with unknown fields refused. It also runs each client end to end through `multi_route` on the fixture nodes in `fixtures/route_client_definitions.json`.

### Adding a client, or a provider path

1. Read the provider's own schema or docs. Copy the request schema into `tests/fixtures/provider_schemas/` with its source URL and date.
2. A new path on an existing client (a BFL path, a fal endpoint segment) is a row in that client's table in `route_clients.py`. A client with no shape for a path refuses it, so this step can't be skipped by accident.
3. A new client is a `run(node, inputs, api_keys, *, route, emit, endpoint)` in `ROUTE_CLIENTS`, keyed by a name in `node_route.ROUTE_HANDLERS`, `check-node-contracts.mjs` `ROUTE_HANDLERS` and the TS `RouteHandler` type. Put the HTTP calls in a `handlers/` module and keep the structural step in `route_clients.py`.
4. Test it with `httpx.MockTransport`: the request against the schema, the output, errors, and cancel where the provider has one. Add a case to the end-to-end test.

## Prices

A route-table node's price entry keys each route by its `pricing` key (default its id):

```json
"flux-3": { "routes": {
  "bfl": { "currency": "usd", "per": "image", "rows": [...] },
  "fal": { "currency": "usd", "per": "image", "provider": "fal", "rows": [...] }
} }
```

- The run is priced on the route it takes. A run that can't start is `unavailable` with the reason, never priced at another route.
- `estimate_routes` gives every route's price at the current settings, for the provider switcher.
- A route entry with `"unconfirmed": true` is a price the provider's page doesn't state exactly; the switcher shows it with `*` (`route_price_unconfirmed` / `routePriceUnconfirmed`). Where two of a provider's own sources disagree (fal's model page and its pricing API), the higher is kept and marked. A single row may carry `"unconfirmed": true` instead, when only some of a route's prices are unsure (FLUX.2 on fal: Flash and Klein); the mark then follows the row the current settings match.
- A row may match `(mode)`, a price variable read from the wired ports, not a saved param: `v2v` with `start_video` wired, `i2v` with `start_image`, `keyframes` or `end_image`, else `t2v` (`model_pricing.VIDEO_MODE` / `pricing.ts` `videoMode`). FLUX 3 Video prices by it.
- A row may also match `(references)`: `some` with an edge into `images`, else `none` (`model_pricing.REFERENCES` / `pricing.ts` `REFERENCES`). Krea 3 prices a run with no references at the exact base price, and a range up to the most references a route takes only once images are wired.
- A Krea route's rows don't match `_kreaAuth`. A plan run is sent to the plan before any row is read (`uses_krea_account`), so the rows are the API balance's price, which the switcher's `Krea · API balance` row shows whatever mode is saved.
- An entry that reads `(source seconds)`, `(output megapixels)` or `(output tier)` (`RUN_TIME_VARIABLES`) is priced by the source clip, which isn't known before the run, so it is unpriced until then. FLUX Video Edit [fast] and Upscale price this way; `per: "megapixel-second"` is BFL's and Replicate's upscale unit.
- A price row can depend on whether a port is connected, using `(wired PORT)`. If a connected input changes the rate and the table gives no estimate, the switcher says **Unpriced**. This covers Kling 4 video references and edits, Kling 4.5 Preview drafts and Happy-Wan input videos whose length is unknown.
- A route with no entry (Krea's Video Edit and Upscale, which have no list price) shows `-`.

## Adding a route-table node

1. Write the node in `frontend/src/constants/nodeDefinitions.ts` (above the generated Krea block) and the same entry in `backend/data/node_definitions.json`. `scripts/export-node-defs.ts` writes the JSON from the TS, but the two already differ in a few labels, so check its diff before keeping it, or insert only the new entries. Give it no `docUrl`: the Krea sync treats `docs/model-providers/krea/krea-gateway.md` as its own and rewrites those nodes.
2. Each route's `handler` names a client in `route_clients.ROUTE_CLIENTS` (see Route clients). Its endpoint must be a path that client has a request shape for. If not, add the shape first.
3. Price it per route in `backend/data/model_pricing.json`, with sources (an `https` url and the quoted price line each).
4. A Krea route on a model the Krea catalog has: add its endpoint to `scripts/sync-krea-catalog.py` `FOLDED` (`endpoint: (node id, route id, {port: Krea field})`) and run the script. The catalog entry gets `foldedInto` (and `portFields`); no Krea node or Krea price is generated for it, and `--check` (`folded_problems`) fails when the node's Krea route sends a param, value or port the entry's request schema doesn't take. A model not in the pinned catalog yet comes in alone with `--openapi <spec> --only <endpoint>` (or `--refresh --only`), which stamps that entry with its own `fetchedAt` and `openapiSha256` and leaves every other entry as pinned.
5. If it's an image, video or audio generator with a prompt, add a moodboard adapter entry (below), or list it in the table's `census` (`excluded` with a reason, or `pending` with the PR that gives it a port).
6. Regenerate, in this order (the model reference reads `route_tables.json`): `backend/.venv/bin/python scripts/generate-route-tables.py`, then `node scripts/generate-model-reference.mjs`.
7. Run `node scripts/check-node-contracts.mjs`.

## Adding a moodboard adapter entry

A node takes a wired Nebula moodboard on an input port `id: "moodboard"`, `dataType: "Moodboard"`, `maxConnections: 1`, declared in both definition files. How it takes the board is its entry in `backend/data/moodboard_adapters.json` (contract 07 section 1.16), keyed by node id and kept sorted:

1. Read the provider's own docs for each image input: what it does (style or content), how many it takes on each route and model, whether items carry a strength and its range. Quote them in `sources` with the date; whatever no page says goes in `unconfirmed`.
2. Classify every `Image` or `Any` input: a slot the board may fill (`slots`, with `max` no more than the port's `maxConnections` and every route's `rules.ports` max), `never` (frames, edit targets, masks, identity, non-image `Any` inputs), or `needsWired`. A model or route that differs gets a `byModel` (`"model=<value>"`) or `byRoute` (`"<route id>"`) override, checked on its own.
3. Pick the channel and `default`: `text-only` (with a `reason`) when no input takes reference images; content references default to `text` (A1); style slots default to `images` only with a source that they are style.
4. Give the weight form the slot needs (`native` for a per-image strength, with the range and `schema` from the Krea catalog; `select` with `rank` otherwise) and the prompt `syntax` (or `null` with a `syntaxReason`).
5. A generated Krea catalog node gets its entry from `scripts/sync-krea-catalog.py` (add it to `BOARD_PORT_MODELS`, classify any new field in `SLOT_FIELDS` or `NEVER_FIELDS`, and add the model to `STYLE_VERIFIED` only with a source); never edit `moodboard_adapters_krea.json` by hand.
6. Take the node off the `census` lists, then run `node scripts/check-node-contracts.mjs` and `backend/.venv/bin/python -m pytest tests/test_moodboard_adapters.py` (from `backend/`). The card's Moodboard line shows what the entry says.

## Tests

- `backend/tests/fixtures/route_cases.json`: shared Python/TS cases. The first 147 are the legacy rule, unchanged; the `definitions` block holds the fixture route tables (`routes-hide` for hidden settings and rule H) and the cases that run on them.
- `backend/tests/fixtures/route_tables.json`: every node's computed routes and param list, and each route-table route's offered params (`routeParams`), pinned (`scripts/generate-route-tables.py --check`). Route cases with `shownRoute` / `routeParams` pin the narrowing in both languages.
- `backend/tests/fixtures/pricing_cases.json`: the `table` node, a five-route fixture, with `runCases` and `routeEstimateCases`; `moded` and `tooled` for `(mode)` and run-time prices; `shippedRouteCases`, each real node's route prices on the shipped table, in both languages.
- `test_route_clients.py` with `fixtures/route_client_definitions.json` and `fixtures/provider_schemas/`: the six clients.
- `test_flux2_nodes.py`: FLUX.2 on both routes, every model's body checked against the provider's schema, the stop-and-offer cases, and `fixtures/flux2_legacy_fal_requests.json`, the requests the old fal-only handler made for every saved combination, replayed through the fal route.
- `test_flux3_nodes.py`: the seven PR 3 nodes (and FLUX.2's shipped price cases). Each route's cheapest run goes through the registry's `multi_route` handler and its one request is checked exactly and against the provider's schema (or the Krea catalog entry's), every route is priced or said to be unpriced, and the `unconfirmed` routes are listed. `route_cases.json` also has cases on the real nodes.
- `backend/tests/fixtures/switch_cases.json`: the switcher joined to the clients. Each case is a click in the Inspector's switcher on a `route_client_definitions.json` node or a real route-table node (`switchToClient.test.tsx` checks what it writes, the card note and what the switcher then shows) and the run of those saved values through `multi_route` (`test_route_clients.py` `test_switch_cases_*` checks the route picked and the one provider request, body checked against the provider's schema, or the stop before any request). Change a click's outcome in one language and this fixture fails there.
- `test_route_schema_coverage.py`: every route-table node, route, combination of the values that control what is shown, and port filling (the required ports plus every subset of the optional ones, so every mode) runs through the real handler; the body validates against the pinned schema with unknown fields refused, every setting shown with a value is sent, and no setting the route hides with those values reaches the body. Every route must reach every endpoint it names (`endpoint` and each `endpointWhen`). It keeps `paramVisibleWhen` honest.
- `test_node_route.py`, `test_maker_routes.py`, `test_route_preflight.py`, `test_billing_choice.py`, `test_route_agent_surfaces.py` (describe_node, MODEL_REFERENCE.md and the card agree per route), `test_agent_knowledge_size.py`, `test_krea_catalog.py` (the `FOLDED` entries and `folded_problems`); `directRoute.test.ts`, `routeTables.test.ts`, `pricing.test.ts`, `runScope.test.ts`, `billingParams.test.ts`, `providerSwitch.test.ts`, `ProviderSwitcher.test.tsx`, `modelDiscovery.test.ts` (the library's provider line).

<div align="center">
  <img src="docs/assets/banner.svg" alt="Nebula Nodes — an open-source canvas for AI graphs" width="900">
</div>

# Nebula Nodes

**A local AI creation studio. Connect models, media, and editable artwork on one canvas.**

Drop nodes, connect their inputs and outputs, and run a creative pipeline using your own provider keys. Generate images, video, audio, text, 3D assets, and worlds. Nebula keeps your graph and downloaded results on your machine. The providers you choose receive your inputs and may keep their own copies of inputs and results. [Who can open those files](docs/PROVIDER-FILES.md).

[Quickstart](#quickstart) · [Recently added](#recently-added) · [Documentation](#documentation) · [Contributing](CONTRIBUTING.md)

## Recently added

### Ideogram 4.6

[Generate, Precise Edit, Remix and Layerize](docs/model-providers/ideogram/4-6.md) let you make an image, paint the area to change, make a variation or split a design into PNG layers. Choose Ideogram or Krea for all except Remix, which uses Ideogram.

### Happy-Wan

[Happy-Wan and Prime](docs/model-providers/fal/happy-wan.md) can generate, edit or extend video on fal or Krea. Start from a prompt, a start or end frame, or a mix of image, video and audio references. Prime also offers 4K HDR.

### Kling 4

Use [Kling 4 Image, Kling 4, Flash or 4.5 Preview](docs/model-providers/fal/kling-4.md) on fal or Krea. To finish a 480p preview, connect its draft ID to a second 4.5 Preview node on the same account. Auto follows the provider that made the draft. For a pasted ID, choose that provider yourself. The 1080p run bills separately for the draft’s original length.

### FLUX 3.1

[FLUX 3.1 Image and Video](docs/model-providers/bfl/flux-3-1.md) run on Black Forest Labs or Krea. Edit an image with a mask, animate a start image, or mix up to eight image, video and audio references in one clip. Both nodes offer Quality and Fast. Existing FLUX 3 nodes keep their model.

### Exa web search

Add your own [Exa API key](https://dashboard.exa.ai/api-keys) in **Settings > Providers**. Use **Exa Search** (`exa-search`) for up to ten sources with links and highlights. Connect **First link** to **Exa Contents** (`exa-contents`) to read one public HTTPS page. If the first result lacks a public HTTPS link, disconnect it and paste another result’s HTTPS link into **Page link**.

At [Exa’s listed prices](https://exa.ai/docs/reference/pricing), an Auto search costs $0.007 and reading one page costs $0.001. [The Exa guide](docs/api-guides/exa.md) covers inputs, limits and agent access. Exa reference discovery in Moodboard and Commons is planned.

### Jev decision nodes (TypeSafe)

Put a judge between your generators. **Jev Decide** asks one typed question about text or images (yes/no, pick one option, or a score) and returns the answer with its probability and confidence, or *unsure* when Jev isn't confident enough. It is also a gate: wire anything into **Through** and it comes out of **On Pass** or **On Fail**, and the nodes on the branch it didn't take are skipped and cost nothing. **Jev Pick Best** picks the best of up to 10 candidate images. **Jev Box** (experimental) finds one thing in an image and returns its box, a crop and an inpainting mask. The Video QC nodes have a Jev mode too. Bring your own TypeSafe key (`TYPESAFE_API_KEY`); a request costs at most $0.0027 ($0.011 with Long context). TypeSafe marks image input as experimental. [Jev guide](docs/api-guides/typesafe.md).

### Projects home

Start at **Projects** to create a blank canvas or reopen recent work. Projects autosave their canvas, outputs, run history and Creator Studio draft locally. Use the home button in any workspace to return to the project list. Rename or delete a project from its card. Deleted projects go to **Recently deleted** for 30 days, where you can restore them (or use Undo right away); generated files always stay in your outputs folder. Existing canvases are preserved as **Recovered canvas**.

Before a run, Nebula asks whenever it can’t put an upper limit on the cost. The question names each affected card and explains what’s missing. A subtotal covers only the listed charges. Fully priced runs use your **Ask before costly runs** setting, including when you rerun from History.

Even below that limit, Nebula stops if a card’s inputs, provider or billing method change, if its price goes up, or if more than five minutes pass before the run starts. The same check applies while Creator Studio adds cards and while a run you accepted waits for another run to finish. Check the current cards and run again.

In History, **Rerun** and **Run failed nodes** use the saved inputs and keep your current edits. If a card would use a different provider or billing method, cost more, or has no saved price to compare, Nebula shows the current terms and asks first.

### Krea models and workspace

Connect your Krea account in Settings or use a Krea API token for **147 Krea models** (51 image, 56 video, 10 audio, 16 enhancement and 14 3D), including GPT Image 2, Nano Banana, Veo, Kling, Seedance, ElevenLabs Music and Scribe, Topaz and Magnific. Choose **Krea** in Create's provider filter or search the node library. Saved recipes keep their account/API-token choice. Workspace nodes cover the rest of Krea: styles and moodboards, 3D export, job history, node apps, Krea Files, Krea Nodes, the Krea Agent, desktop apps and usage ([what each supports](docs/model-providers/krea/krea-workspace.md)). [Connect Krea with MCP](docs/KREA-MCP.md) · [Model workflows](docs/api-guides/krea.md).

On cards that run only on Krea, look for **This node** in the inspector. It shows the card’s share of the run estimate, **Krea plan** for workspace compute or **Unpriced** when Nebula can’t estimate the charge. [How Krea prices are calculated](docs/model-providers/krea/krea-gateway.md#api-prices).

### Paper Source

Link an editable logo or asset from **[Paper](https://paper.design)** to a canvas node and use its exported artwork downstream. **Open in Paper** takes you back to the original; edit it, return to Nebula, and **Refresh source** to capture the new artwork.

When the artwork changes, refresh marks previous results **out of date**. Choose **Rerun with latest source** to run the saved recipe again. Your connections, earlier snapshots, and run history stay intact. **Refresh alone never triggers generation.**

<div align="center">
  <img src="docs/assets/paper-source.png" alt="Paper Source with a refreshed cyan logo, the earlier pink animation marked out of date, and a new cyan animation below it" width="900">
</div>

Requires Paper Desktop running on the same computer as the Nebula backend, signed in to your own Paper account. [Paper setup and workflow](docs/PAPER-SOURCE.md) · [Watch the 40-second demo](docs/demo/paper-linked-source/renders/paper-linked-source-demo.mp4)

## What you can do

- **Build visual pipelines** with typed ports for images, video, audio, text, SVG, 3D, and reusable references.
- **Choose provider nodes or universal nodes** for FAL, Replicate, OpenRouter, and Nous Portal. Browse the [node catalog](docs/MODEL_REFERENCE.md) and [provider guides](docs/api-guides/README.md).
- **Iterate on part of a graph** with partial execution, caching, and streaming previews.
- **Work across Canvas, Create, Cinema, Character, and Moodboard**, then assemble clips in the Video or Remotion editor.
- **Keep your work** with saved JSON graphs, local media outputs, and run history.
- **Build with an agent** using your local Claude Code or Codex login. Choose the model and thinking effort in Chat. [Chat setup](docs/CHAT-SETUP.md).
- **Bring your own agent.** Chat with your own Claude Code, Codex, Gemini CLI or Antigravity setup (your hooks, MCP servers and memory), or any agent that speaks the Agent Client Protocol. Nebula adds its canvas tools, shows the agent's plan and tool calls, and turns its permission requests into Allow once / Deny cards. These agents aren't sandboxed; read the notice first. [Personal agents](docs/PERSONAL-AGENTS.md).
- **Watch agents work live.** Each agent session that edits the canvas gets its own named cursor that glides to the node it touches, pulls wires port to port and narrates in one line. Agents read the canvas with `nebula look` instead of taking screenshots, and `nebula watch` tells them when you change something. Pin a short note to a node ("warmer", "redo this one") and agents see it in `nebula look` and answer it on the pin. Before a paid run or a bigger change, agents can propose it instead: you see ghost nodes and dashed wires, drag them where you want, and Accept or Reject. [Agent cursors](docs/MCP-SETUP.md#agent-cursors-nebula-look-and-nebula-watch), [pins](docs/MCP-SETUP.md#pins), [proposals](docs/MCP-SETUP.md#proposals).
- **Work in Nebula from any MCP client.** Claude Desktop, Cursor, Claude Code or Codex can find models, build a graph in one all-or-nothing edit, run it and see the results inline, under the same spending limits as the CLI. [Building and running over MCP](docs/MCP-SETUP.md#building-and-running-over-mcp).
- **Teach Claude Code and Codex the CLI.** `backend/.venv/bin/python -m nebula skill install` links this checkout's `nebula` skill into `~/.claude/skills` and `~/.agents/skills` (`--copy` copies it instead). Whatever was there is moved to a dated backup. [The nebula skill](docs/MCP-SETUP.md#the-nebula-skill).
- **Make moodboards from an agent.** `nebula moodboard new|add|set|analyze` and the matching MCP tools build Moodboard Studio boards from files, folders and image links. [Moodboards from the CLI and MCP](docs/MCP-SETUP.md#moodboards-from-the-cli-and-mcp).
- **Connect your own agent.** Settings > Preferences > Agent spending > Connect your agent gives Hermes, OpenClaw, Claude Desktop, Claude Code, Cursor or Codex a token, a cursor name and color, a daily limit, and the exact config to paste. `nebula mcp connect <app>` applies it from the terminal. [Connect your agent](docs/MCP-SETUP.md#connect-your-agent).
- **Set what agents may spend.** In Settings > Preferences, cap an agent run, a whole chat session, what every agent outside Nebula's chats spends together over 24 hours (restarts don't reset it), runs billed to your Krea plan (10 until you pick a number), or one model per run and per session. Give an outside agent like Hermes or Claude Desktop its own token to see and cap its share ([Connect your agent](docs/MCP-SETUP.md#connect-your-agent)). When a run crosses a limit or the full cost is unknown, the agent needs your approval through a proposal. This applies to unpriced runs even with all spending limits off. Your own runs are never capped. [Spending limits](docs/MCP-SETUP.md#spending-limits).

## Quickstart

Use **Python 3.12** and **Node.js 22 or newer**. Install **FFmpeg** (`ffmpeg` and `ffprobe` on your PATH) for video processing and QC, and the **Cairo** library for SVG rendering. `bash scripts/setup.sh` checks these and installs the backend and frontend dependencies in one step; the commands below do the same by hand.

We recommend **FFmpeg 9.0.2 or later**. Older versions can drop the last frame of an export. [Video trimming limits](#video-trimming-limits)

```bash
git clone https://github.com/JustinPerea/nebula-nodes.git
cd nebula-nodes
```

On macOS, install the system dependencies with `brew install python@3.12 node ffmpeg cairo`. If SVG rendering cannot load Cairo, run `bash scripts/setup.sh` again after installing it.

**Terminal 1 — backend**, from the repository root:

```bash
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
backend/.venv/bin/python backend/devserver.py --port 8000
```

In an interactive terminal, the backend prints a private link to the canvas. Keep the link to yourself. It unlocks Settings, provider keys, agent chats and proposal approvals until the backend stops.

If you redirect output or start the backend without an interactive terminal, it hides the link. Start the frontend first, then use `backend/.venv/bin/python backend/devserver.py --port 8000 --open` to open the canvas as yourself. A tab opened without the link can still build and run graphs. Read the [local trust model](SECURITY.md) and [agent permissions](docs/MCP-SETUP.md#who-counts-as-the-person) before granting access.

**Terminal 2 — frontend**, from the repository root:

```bash
npm --prefix frontend ci
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

To run a second copy next to this one (for tests or screenshots), see [Running a second, isolated dev instance](CONTRIBUTING.md#running-a-second-isolated-dev-instance); otherwise it can find and write to the backend on port 8000.

### Your first graph without a key

Run **Text Input → Preview** locally. You don’t need a provider account or API key.

1. Open the link printed in Terminal 1 or use the tab opened by `--open`. In **Projects**, click **New project** to start with a blank canvas.
2. If you see the welcome screen, click **Start browsing**. You can also open the **Nodes** panel with **Add nodes** (+) on the left.
3. Search for **Text Input**, drag it onto the canvas and type `Hello, Nebula!` into the node.
4. Search for **Preview** and drag it onto the canvas. Drag from the **Text** output on **Text Input** to the **Input** port on **Preview**.
5. Click **Run** in the toolbar. **Preview** should show `Hello, Nebula!`.

Nebula names new projects **Untitled project**, **Untitled project 2**, and so on. To rename the open project, double-click its title, type a new name, and press **Enter**.

### Optional paid image generation

To try **Text Input → GPT Image 2 → Preview**, you’ll need an OpenAI API key. Provider usage is billed to your accounts.

Open **Settings** (the gear at the top right of Projects, or the bottom of the left rail inside a project). Under **Providers**, find **OpenAI**, click **Add key**, paste your API key and click **Save key**.

In a new project, enter an image prompt in **Text Input**. Connect its **Text** output to **Prompt** on **GPT Image 2**, then connect **Image** to **Input** on **Preview**. Click **Run**.

If the key is missing, add it as above. If OpenAI rejects it, open the **…** menu on the OpenAI row, choose **Replace key**, save a valid key and try again.

Keys are stored in the gitignored, plaintext `settings.json`. They are never read from your shell: `devserver.py` drops provider key variables like `OPENAI_API_KEY` from the backend's environment and prints the names it ignored.

Generated files go to `output/` by default; change the location in **Settings → Storage**.

**The desktop app is being rebuilt from scratch.** For now, run Nebula in the browser as above. The previous macOS app (Nebula.app, Electron with a managed backend) is kept on the [`archive/desktop-v1`](https://github.com/JustinPerea/nebula-nodes/tree/archive/desktop-v1) branch for reference. Agent chat and Paper are optional; configure them when you need them.

## Video trimming limits

- **Check the last frame.** With FFmpeg 7.1.5, a 60 fps cut from frame 123 through 318 ended at 317. FFmpeg 9.0.2 kept all 196 frames.
- **Keep the original timeline.** On 7.1.5, opening an exported file and exporting it again can shorten it or drop another frame. Export from the original timeline each time.
- **Check very short cuts.** On 7.1.5, cutting a single frame from a previously trimmed MP4 can leave you with an empty clip. If the video starts after the audio, a trim can also end a frame early.
- **Check short shots between speed changes.** Pressing **I** or **O** close to the other edge of a shot can leave that shot out of the export.
- **Check duration separately from frame count.** A 30 fps export on 9.0.2 measured about a third of a millisecond short even though it kept every frame. The difference stayed the same on re-export.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Exa](docs/api-guides/exa.md) | Find sources and read a page with your Exa key |
| [Nebula × QuiverAI](https://justinperea.com/lab/nebula-quiver) | Explore the QuiverAI integration |
| [Paper Source](docs/PAPER-SOURCE.md) | Link artwork, edit, refresh, and rerun |
| [Node catalog](docs/MODEL_REFERENCE.md) | Nodes, parameters, ports, and endpoints |
| [Model pricing](docs/MODEL-PRICING.md) | Run cost estimates, the cost confirm, and keeping prices current |
| [Provider guides](docs/api-guides/README.md) | Example pipelines and API coverage |
| [External-agent MCP](docs/MCP-SETUP.md) | Build and run from any MCP client (`find_nodes`, `describe_node`, `edit_canvas`, `run_nodes`, `view_output` with inline previews, spending limits), canvas selection, `look_at_canvas`, agent cursors, `wait_for_canvas_change`, `resolve_pin` and proposals |
| [Provider contracts](docs/contracts/README.md) | Maintained API contracts and verification |
| [Architecture](ARCHITECTURE.md) | How the backend, frontend, CLI and contracts connect, and why |
| [Contributing](CONTRIBUTING.md) | Development checks and adding nodes |
| [Agent guide](AGENTS.md) | Commands and rules for coding agents |

## Contributing and support

[Issues](https://github.com/JustinPerea/nebula-nodes/issues) and pull requests are welcome. Read the [contribution guide](CONTRIBUTING.md) before adding a node or changing a provider integration.

Please [report security concerns privately](SECURITY.md).

## License

Nebula Nodes code is licensed under [AGPL-3.0](LICENSE). The video editor and export worker use Remotion under its [separate license](https://github.com/remotion-dev/remotion/blob/v4.0.479/LICENSE.md). For-profit organizations with four or more employees need a Company License for commercial use. See [third-party notices](THIRD_PARTY_NOTICES.md) for eligibility, restrictions and other dependencies.

from __future__ import annotations

import argparse
import os
import sys
from contextlib import nullcontext
from pathlib import Path

from services.cursor_actions import (ACTIONS as CURSOR_ACTIONS, surface_clash, surface_exclusive,
                                     refusal as cursor_action_refusal)

from .client import NebulaClient
from .parser import NebulaArgumentParser


def _positive_int(text: str) -> int:
    try:
        value = int(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"'{text}' isn't a whole number") from None
    if value < 1:
        raise argparse.ArgumentTypeError("must be 1 or more")
    return value


# `nebula --help`'s closing section: how an orchestrator gives each subagent its
# own cursor (design, PR #211). The same text is in skills/nebula and
# docs/MCP-SETUP.md, "Agent cursors".
CURSOR_ENV_HELP = """\
your cursor on the person's canvas:
  NEBULA_AGENT_NAME     the name it shows (in-app agents are named for you)
  NEBULA_AGENT_SESSION  which of your sessions this is, up to 64 of A-Z a-z 0-9 _ . : -
                        Each session gets its own cursor: "Claude Code", then
                        "Claude Code · 2". Unset under Claude Code, the CLI uses
                        your Claude Code session, which subagents share, so
                        every subagent moves its parent's cursor. To give each
                        subagent its own, give each a different value and send
                        it on every call it makes:
                        NEBULA_AGENT_SESSION=agent-a nebula point n2
                        It also keys your scene reads, so read and write with it.
                        Only the person's canvas shows sessions; nebula look and
                        nebula agents list one cursor per agent."""


def _cursor_action(value: str) -> str:
    """`nebula point --action`: one of the ten, else the same line the
    backend and MCP give (design, PR #211)."""
    if value not in CURSOR_ACTIONS:
        raise argparse.ArgumentTypeError(cursor_action_refusal(value))
    return value


def build_parser() -> argparse.ArgumentParser:
    # NebulaArgumentParser (cli/parser.py): errors say "Did you mean ...?" and
    # print only that command's usage; `describe` and `find` are hidden
    # aliases of `info` and `nodes`. Every subcommand parser is one too.
    parser = NebulaArgumentParser(
        prog="nebula",
        usage="nebula [--url URL] <command> [options]",
        description="Nebula Nodes CLI — build and run media generation pipelines",
        epilog=CURSOR_ENV_HELP,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        start_hint=True,
    )
    parser.add_argument("--url", default=None,
                        help="Backend URL (default: $NEBULA_URL, else the address in $NEBULA_URL_FILE, "
                             "else http://localhost:8000)")
    sub = parser.add_subparsers(dest="command", metavar="<command>", prog="nebula")

    # -- Discovery --
    context_p = sub.add_parser(
        "context", help="Start here: the canvas, pins, proposals, every board, the nodes that run here with "
                        "prices, and the spend limits, in one call")
    context_p.add_argument("--json", action="store_true", help="Print it as JSON, as the backend sends it")

    nodes_p = sub.add_parser(
        "nodes", help="Node types that run here, with how and their prices (--all: every one, and what it needs)",
        description="Node types that run here, best matches first: how each runs (key, free, krea, nous) and its "
                    "price per run at default settings, then how many more need a key. MCP's find_nodes gives the "
                    "same answer.",
        start_hint=True)
    nodes_p.add_argument("words", nargs="*", metavar="WORD",
                         help="Search: every word must be in the id, name or description (e.g. nebula nodes image edit)")
    nodes_p.add_argument("--filter", dest="query", help="Search by id, name or description (the same as words)")
    # MCP's word for it (find_nodes(query=...)); hidden so the help doesn't grow.
    nodes_p.add_argument("--query", dest="query", help=argparse.SUPPRESS)
    nodes_p.add_argument("--category", help="Only this category: an id (image-gen) or its short name (image)")
    nodes_p.add_argument("--all", dest="show_all", action="store_true",
                         help="Also list the node types that can't run here, each with what it needs (a key, a sign-in)")
    nodes_p.add_argument("--limit", type=_positive_int, metavar="N",
                         help="At most N rows, best matches first (default: every match)")
    nodes_p.add_argument("--json", action="store_true",
                         help="Print the answer as JSON, as MCP find_nodes returns it")

    info_p = sub.add_parser("info", help="Show full detail for a node", start_hint=True)
    info_p.add_argument("node_id",
                        help="Node definition ID (nebula-moodboard), or a node's exact name (Moodboard, any case) "
                             "when one node has it; it then says the id. apply, create and quick take ids only")

    keys_p = sub.add_parser(
        "keys", help="Which provider keys are set, and the Settings agents read (never a key's ending)",
        description="Which provider keys are set, as MCP get_settings says it: set or not set, never any part "
                    "of a key. The app alone gets a key's last characters, with the person token, and the CLI "
                    "never has the person token. Also the Settings agents read: execution mode, batch cap, "
                    "Krea connection, export folder, routing. `nebula providers` says whether the keys work.")
    keys_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP get_settings returns it")
    providers_p = sub.add_parser(
        "providers", help="Whether each provider's key works, and the Krea account connection",
        description="Whether each provider's key works (MCP provider_status): Nebula checks keys with free, "
                    "read-only calls only, never a generation, and keeps the results 5 minutes. No part of a "
                    "key is ever shown (the CLI has no person token), and a pending Krea sign-in link stays "
                    "with the person.")
    providers_p.add_argument("--refresh", action="store_true", help="Check again now instead of the 5-minute cache")
    providers_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP provider_status returns it")

    # -- Graph --
    create_p = sub.add_parser("create", help="Create a node in the graph")
    create_p.add_argument("node_id", help="Node definition ID")
    # action='append' + nargs='*' lets the user combine styles:
    #   --param a=1 --param b=2 --param c=3       (one k=v per flag, repeated)
    #   --param a=1 b=2 c=3                       (multiple k=v per flag, single use)
    # We flatten the list-of-lists downstream. With bare nargs='*' alone, each
    # subsequent --param OVERWROTE the previous one — so only the last k=v made
    # it through. That silently dropped model= and aspect_ratio= when callers
    # followed the documented `--param k=v --param k=v` style.
    create_p.add_argument("--param", action="append", nargs="*", default=[], metavar="key=value",
                          help="Set params (repeat flag or pass multiple k=v per flag)")

    connect_p = sub.add_parser("connect", help="Connect two ports")
    connect_p.add_argument("src", help="Source (e.g. n1:image)")
    connect_p.add_argument("dst", help="Destination (e.g. n2:image)")

    set_p = sub.add_parser("set", help="Update params on a node")
    set_p.add_argument("node_ref", help="Node reference (e.g. n1)")
    set_p.add_argument("params", nargs="+", metavar="key=value",
                       help="Params to set (e.g. aspect_ratio=9:16)")

    delete_p = sub.add_parser("delete", help="Delete nodes and their connections")
    delete_p.add_argument("node_refs", nargs="+", metavar="node", help="Node references (e.g. n3)")

    disconnect_p = sub.add_parser("disconnect", help="Remove a connection")
    disconnect_p.add_argument("src", help="Source (e.g. n1:image)")
    disconnect_p.add_argument("dst", help="Destination (e.g. n2:image)")

    rename_p = sub.add_parser("rename", help="Rename a node on the canvas (empty name restores the model's)")
    rename_p.add_argument("node_ref", help="Node reference (e.g. n2)")
    rename_p.add_argument("label", nargs="*", help="New name")

    move_p = sub.add_parser("move", help="Move nodes on the canvas")
    move_p.add_argument("moves", nargs="+", metavar="node=x,y",
                        help="Where to put each node, in canvas coordinates (e.g. n2=400,120)")

    projects_p = sub.add_parser("projects", help="List saved projects")
    projects_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP list_projects returns it")
    project_p = sub.add_parser(
        "project", help="Start a new project or open a saved one on the canvas; rename, read or size a saved one")
    project_sub = project_p.add_subparsers(dest="project_command", required=True)
    project_new_p = project_sub.add_parser(
        "new", help="Start a new, empty project and open it on the canvas",
        description="Start a new, empty project and open it on the canvas. The project that was open "
                    "is saved as it is, and the person can switch back to it.")
    project_new_p.add_argument("name", nargs="*", help="Project name (omit for the next available default)")
    project_open_p = project_sub.add_parser("open", help="Switch the canvas to a saved project")
    project_open_p.add_argument("project_id", help="Project id (from `nebula projects`)")
    project_rename_p = project_sub.add_parser(
        "rename", help="Rename a saved project (the canvas header shows it at once)",
        description="Rename a saved project, as the canvas header does (MCP rename_project). The name is "
                    "trimmed, 1 to 120 characters; put -- before a name that starts with a dash "
                    "(nebula project rename <id> -- -draft). It prints the old and new names and the "
                    "command that puts the old one back; other agents see a project.renamed event "
                    "under your $NEBULA_AGENT_NAME.")
    project_rename_p.add_argument("project_id", help="Project id (from `nebula projects`), or current: the open one")
    project_rename_p.add_argument("name", nargs="+", help="New name")
    project_rename_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP rename_project returns it")
    project_show_p = project_sub.add_parser(
        "show", help="Read a saved project without opening it: nodes, connections, cover, run history",
        description="Read a saved project without opening it (MCP get_project). Nodes come as `nebula look` "
                    "shows them: name, model, params with secrets hidden, a universal node's ports, which "
                    "outputs exist (never their values), state and the last error, with any key a provider "
                    "quoted hidden. Then the connections, the cover and the newest 20 runs: what each ran and made.")
    project_show_p.add_argument("project_id", help="Project id (from `nebula projects`), or current: the open one")
    project_show_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP get_project returns it")
    project_size_p = project_sub.add_parser(
        "size", help="How big a project is against the 16 MB save limit, and what takes the space",
        description="A project's size as a save measures it (MCP project_size): the save limit, whether the "
                    "person's canvas has paused saving it (over the limit), and the ten largest parts, largest "
                    "first, with node ids. Read-only: trim with `nebula apply` (shorter params, removals), and "
                    "ask the person before deleting their work.")
    project_size_p.add_argument("project_id", nargs="?", default="current",
                                help="Project id (from `nebula projects`), or current (the default): the open one")
    project_size_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP project_size returns it")

    trash_p = sub.add_parser(
        "trash", help="Recently deleted moodboards, characters, Styles and projects: list them or restore one")
    trash_sub = trash_p.add_subparsers(dest="trash_cmd", required=True)
    trash_list_p = trash_sub.add_parser("list", help="What's in Recently deleted, newest first")
    trash_list_p.add_argument("--kind", choices=["moodboard", "character", "style", "project"], help="Only this kind")
    trash_list_p.add_argument(
        "--scope", choices=["global", "project"],
        help="Narrow boards, characters and Styles as their lists do: global (those in no project) or project "
             "(with --project). With a scope, projects aren't listed")
    trash_list_p.add_argument("--project", dest="project", metavar="ID",
                              help="A project's id, or current for the one open on the canvas; alone it means "
                                   "--scope project")
    # MCP's name for it (list_trash(project_id=...)); hidden so the help doesn't grow.
    trash_list_p.add_argument("--project-id", dest="project", help=argparse.SUPPRESS)
    trash_list_p.add_argument("--json", action="store_true", help="Print the raw JSON")
    trash_restore_p = trash_sub.add_parser(
        "restore", help="Bring one back with the same id (nodes that point at it work again)")
    trash_restore_p.add_argument("target", nargs="+", metavar="[kind] id",
                                 help="The id from `nebula trash list`, optionally after its kind "
                                      "(moodboard, character, style or project)")

    sub.add_parser("graph", help="Show current graph state")
    sub.add_parser("selection", help="Show nodes currently selected on the canvas")

    look_p = sub.add_parser("look", help="Read the canvas as data: what's on screen, states, connections, agent cursors")
    look_p.add_argument("--json", action="store_true", help="Print the raw snapshot JSON")

    point_p = sub.add_parser(
        "point", help="Move your cursor on the canvas so the user sees where you are working",
        description="Point at a node, a port or a spot. With only --say (no target) the line shows where your "
                    "cursor already is, and it doesn't move; with no cursor yet it starts at the middle of the "
                    "person's view, or at 0,0 when no canvas has reported its view. Each session of yours has its "
                    "own cursor: give each subagent its own $NEBULA_AGENT_SESSION, or a subagent moves its parent's "
                    "cursor (see `nebula --help`).")
    point_p.add_argument("target", nargs="?", default=None,
                         help="Node (n2), port (n2.prompt) or flow coordinates (120,-40); leave it out to say "
                              "something where your cursor is")
    point_p.add_argument("--moodboard", default=None, metavar="BOARD",
                         help="Point at a moodboard instead of a node or a spot: its id or exact name. Nebula "
                              "never opens a panel or scrolls for the person: your cursor parks at the button "
                              "that opens the Moodboard panel, or at the edge of what they see. Flags, not a "
                              "target string, because a node id may hold a colon. Not with a target or --from")
    point_p.add_argument("--image", default=None, metavar="N",
                         help="With --moodboard: one of its images, by number (12 or #12) or id")
    point_p.add_argument("--character", default=None, metavar="NAME_OR_ID",
                         help="Point at a Character instead of a node or a spot: its id or exact name "
                              "(`nebula character list`). Nebula never opens a panel or scrolls for the person: "
                              "your cursor parks at the button that opens the Assets dock, or at the edge of what "
                              "they see. Not with a target or --from, or with --moodboard or --style")
    point_p.add_argument("--view", default=None, metavar="N",
                         help="With --character: one of its reference views, by number (2 or #2; 1 is the cover)")
    point_p.add_argument("--style", default=None, metavar="NAME_OR_ID",
                         help="Point at a Style instead of a node or a spot: its id or exact name "
                              "(`nebula style list`). Not with a target or --from, or with --moodboard or "
                              "--character")
    point_p.add_argument("--part", default=None, metavar="PART",
                         help="With --moodboard, --character or --style: a control: name, direction, avoid, colors "
                              "or colors-out (the keep-out colors) on a board; note or weight on an --image; name, "
                              "subject-type, views, traits or seed on a character; name, category, prompt, "
                              "settings, model, references or thumbnail on a style")
    point_p.add_argument("--say", default="",
                         help="Short line shown next to your cursor: your own action only "
                              "(what you noticed goes in `nebula note`)")
    point_p.add_argument("--from", dest="origin", help="Start of a drag gesture (same forms as target)")
    point_p.add_argument("--action", type=_cursor_action, metavar="{" + ",".join(CURSOR_ACTIONS) + "}", default=None,
                         help="What you are doing there, and how the cursor shows it (with no --say it "
                              "shows a line of its own; see docs/MCP-SETUP.md): move (going there; no "
                              "gesture), look (reading; an arc sweeps once: \"Looking at “Brief”\"), think "
                              "(its glow breathes: \"Thinking\"), type (a prompt or field; a caret, or an "
                              "underline at a port: \"Writing the prompt for “FLUX.2”\"), click (a press and "
                              "a ring), drag (connecting, with --from; a connection is pulled: \"Connecting "
                              "“Brief” to “FLUX.2”\"), run (an arc circles once: \"Started “FLUX.2”\"), "
                              "propose (waiting for the person's OK; a dashed glow and a ghost card: "
                              "\"Waiting for your OK\", until that proposal is decided or expires), wait "
                              "(for their answer to a question you asked; a dashed glow and a pin: "
                              "\"Waiting for your answer\", until they answer or dismiss it), error (something failed; a shake and a red "
                              "flash: \"Couldn’t run “FLUX.2”\" or \"Couldn’t do that\"). "
                              "Default: move, or drag with --from")
    point_p.add_argument("--as", dest="agent_name",
                         help="Cursor name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    watch_p = sub.add_parser("watch", help="Wait for canvas changes and print what changed and who did it")
    watch_p.add_argument("--once", action="store_true",
                         help="Block until the next batch of changes, print it, and exit")
    watch_p.add_argument("--timeout", type=float, default=None,
                         help="Give up after this many seconds (default: 600 with --once, none otherwise)")
    watch_p.add_argument("--json", action="store_true",
                         help="JSON Lines (one event per line); with --once, the whole response")
    watch_p.add_argument("--since", type=int, default=None,
                         help="Start after this event cursor (from `nebula look` or a previous watch)")
    watch_p.add_argument("--journal", default=None, help="Journal id the --since cursor belongs to")
    watch_p.add_argument("--kinds", default=None,
                         help="Only these kinds, e.g. node,pin,proposal or node.params")
    watch_p.add_argument("--include-self", dest="include_self", action="store_true",
                         help="Also show changes you made yourself")
    watch_p.add_argument("--as", dest="agent_name",
                         help="Your agent name, used to skip your own changes (default: $NEBULA_AGENT_NAME)")

    sub.add_parser("pins", help="List the notes the person pinned on the canvas for agents")

    pin_p = sub.add_parser("pin", help="Answer a note the person pinned for agents")
    pin_sub = pin_p.add_subparsers(dest="pin_cmd", required=True)
    resolve_p = pin_sub.add_parser("resolve", help="Reply in one line and mark the note done")
    resolve_p.add_argument("pin_id", help="Pin id from `nebula look` or `nebula pins` (e.g. pin_8c41d2aa)")
    resolve_p.add_argument("--say", required=True,
                           help="Your one-line reply (280 characters max): your own answer only; "
                                "what you noticed goes in `nebula note`")
    resolve_p.add_argument("--as", dest="agent_name",
                           help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    note_p = sub.add_parser(
        "note",
        help="Tell the person what you noticed, a report or a suggestion: they read it under Updates "
             "in the top right (your cursor's --say is for your own action)",
        description=(
            "Posts an update. The person reads it in the Updates list in the top right of every screen, saved "
            "with the project. With --board it is kept with that board (`nebula notes --board <name>` lists "
            "it): the person sees it in Moodboard Studio's corner under \"This moodboard\" while that board is open, "
            "and nowhere else, so leave out --board to reach them on any screen. On a board, #12 "
            "in the text names image 12 and "
            "always shows its current number; a number not on the board refuses the update. Never quote a "
            "private note. At most 6 a minute. Updates carry no buttons: make the change, or propose it."
        ),
    )
    note_p.add_argument("text", help="One plain line, 240 characters max")
    note_p.add_argument("--board", help="A moodboard id or exact name: keep it with that board (shown in Moodboard Studio under This moodboard while it is open; leave out to reach the person anywhere)")
    note_p.add_argument("--ref", dest="refs", action="append", default=[], metavar="IMAGE",
                        help="With --board: an image it is about, by number or id (repeatable, 12 max)")
    note_p.add_argument("--node", dest="nodes", action="append", default=[], metavar="nX",
                        help="A canvas node it is about, e.g. --node n7 (repeatable, 12 max)")
    note_p.add_argument("--since-last-turn", dest="since_last_turn", action="store_true",
                        help="About what the person changed since your last turn (replaces your unread one)")
    note_p.add_argument("--json", action="store_true", help="Print the raw result JSON")
    note_p.add_argument("--as", dest="agent_name",
                        help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    notes_p = sub.add_parser("notes", help="List the Updates agents posted for the person (newest first)")
    notes_p.add_argument("--board", help="A moodboard id or exact name: that board's Updates")
    notes_p.add_argument("--unread", action="store_true", help="Only those the person hasn't opened")
    notes_p.add_argument("--json", action="store_true", help="Print the raw listing JSON")

    propose_p = sub.add_parser(
        "propose",
        help="Propose a change for the person to accept or reject on the canvas (use before paid runs)",
        description=(
            "Builder: nebula propose --note \"Widen the take and upscale it\" --add +up=topaz-image-upscale "
            "--param +up.upscale_factor=2 --wire n4:image +up:image --set n4.aspect_ratio=16:9 "
            "--rename +up=\"Hero, upscaled\" --run +up --wait --timeout 100. "
            "New nodes use refs like +up; existing nodes use their ids (n4). Or pass --file plan.json "
            "with {note, nodes, edges, params, run, rename}. A proposal can't move, remove, unwire or "
            "arrange nodes, or rename existing ones: `nebula apply` does that directly. A --set of a "
            "node's model whose new ports it knows drops the connections the new model can't take when "
            "the person accepts, and lists them (`removes` lines, removedEdges in --json); a --set that "
            "clears the model is refused, and `nebula apply` "
            "still refuses that change until you --unwire them. Each proposal also "
            "posts an Update (\"Proposes 3 changes on the canvas\" under your name, with Review) that the person sees "
            "on every screen, so don't also send a `nebula note` about it; `nebula notes` shows how it ended."
        ),
    )
    propose_p.add_argument("--file", help="JSON file with {note, nodes, edges, params, run, rename}")
    propose_p.add_argument("--note", help="One line the person reads (160 characters max): your own proposal "
                                          "only; what you noticed goes in `nebula note`")
    propose_p.add_argument("--add", action="append", default=[], metavar="+ref=definitionId",
                           help="A new node, e.g. --add +up=topaz-image-upscale (repeatable)")
    propose_p.add_argument("--param", action="append", nargs="*", default=[], metavar="+ref.key=value",
                           help="A param on a new node, e.g. --param +up.upscale_factor=2 (repeatable)")
    propose_p.add_argument("--set", dest="set_params", action="append", default=[], metavar="nX.key=value",
                           help="Change a param on an existing node, e.g. --set n4.aspect_ratio=16:9 (repeatable)")
    propose_p.add_argument("--wire", action="append", nargs=2, default=[], metavar=("SRC:port", "DST:port"),
                           help="A connection, e.g. --wire n4:image +up:image (repeatable)")
    propose_p.add_argument("--run", action="append", default=[], metavar="REF",
                           help="Run this node after the person accepts (repeatable)")
    propose_p.add_argument("--at", action="append", default=[], metavar="+ref=x,y",
                           help="Where a new node goes, e.g. --at +up=820,140")
    propose_p.add_argument("--rename", action="append", default=[], metavar="+ref=name",
                           help="Name a new node, e.g. --rename +g=\"Lake hero\" (accepting applies it; "
                                "rename existing nodes with `nebula rename`)")
    # `nebula apply`'s other options: taken here only to say propose doesn't do them.
    propose_p.add_argument("--move", action="append", default=[], help=argparse.SUPPRESS)
    propose_p.add_argument("--remove", action="append", default=[], help=argparse.SUPPRESS)
    propose_p.add_argument("--unwire", action="append", nargs=2, default=[], help=argparse.SUPPRESS)
    propose_p.add_argument("--arrange", nargs="?", const="right", default=None, help=argparse.SUPPRESS)
    propose_p.add_argument("--wait", action="store_true", help="Wait for the person to accept or reject")
    propose_p.add_argument("--timeout", type=float, default=600.0, help="With --wait, give up after this many seconds")
    propose_p.add_argument("--json", action="store_true", help="Print the raw proposal JSON")
    propose_p.add_argument("--as", dest="agent_name",
                           help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    apply_p = sub.add_parser(
        "apply",
        start_hint=True,
        help="Edit the canvas directly in one step, all or nothing (never runs anything)",
        description=(
            "Builder: nebula apply --add +p=text-input --param +p.value=\"a lighthouse\" "
            "--add +img=nano-banana --wire +p:text +img:prompt --rename +img=\"Hero shot\" "
            "--move n3=400,120 --remove n7 --unwire n1:text n2:prompt. "
            "New nodes use refs like +img; existing nodes use their ids (n4). Or pass --file plan.json "
            "(- reads standard input) with {note, nodes, edges, params, rename, move, remove, unwire, "
            "arrange}: the plan `nebula propose` takes (without run), plus what only a direct edit does. "
            "If any part is refused, nothing "
            "changes. There's no limit on how much one plan adds. "
            "A file can also hold {\"steps\": [plan, plan, ...]}: each step is applied in order as its "
            "own all-or-nothing edit, and a later step can use the +refs an earlier step created. If a "
            "step is refused, it stops there and says which earlier steps were applied. "
            "\"arrange\": true (or {\"direction\": \"down\", \"gap\": 120}) has the canvas lay out that "
            "plan's new nodes by their real size once it draws them; with no canvas open, the first one "
            "that opens does it. It prints each new node's id; run them with `nebula run` after."
        ),
    )
    apply_p.add_argument("--file", help="JSON plan file, or - for standard input")
    apply_p.add_argument("--note", help="One line saying what this does (shown with your cursor): your own "
                                        "edit only; what you noticed goes in `nebula note`")
    apply_p.add_argument("--add", action="append", default=[], metavar="+ref=definitionId",
                         help="A new node, e.g. --add +img=nano-banana (repeatable)")
    apply_p.add_argument("--param", action="append", nargs="*", default=[], metavar="+ref.key=value",
                         help="A param on a new node, e.g. --param +img.aspect_ratio=16:9 (repeatable)")
    apply_p.add_argument("--set", dest="set_params", action="append", default=[], metavar="nX.key=value",
                         help="Change a param on an existing node, e.g. --set n4.prompt=warmer (repeatable)")
    apply_p.add_argument("--wire", action="append", nargs=2, default=[], metavar=("SRC:port", "DST:port"),
                         help="A connection, e.g. --wire +p:text +img:prompt (repeatable)")
    apply_p.add_argument("--at", action="append", default=[], metavar="+ref=x,y",
                         help="Where a new node goes, e.g. --at +img=820,140")
    apply_p.add_argument("--rename", action="append", default=[], metavar="REF=name",
                         help="Name a node, e.g. --rename n4=\"Hero shot\" (empty restores the model's name)")
    apply_p.add_argument("--move", action="append", default=[], metavar="REF=x,y",
                         help="Move a node, e.g. --move n4=400,120 (repeatable)")
    apply_p.add_argument("--remove", action="append", default=[], metavar="nX",
                         help="Delete a node and its connections (repeatable)")
    apply_p.add_argument("--unwire", action="append", nargs=2, default=[], metavar=("SRC:port", "DST:port"),
                         help="Remove a connection, e.g. --unwire n1:text n2:prompt (repeatable)")
    apply_p.add_argument("--arrange", nargs="?", const="right", default=None, choices=("right", "down"),
                         help="Have the canvas lay out the new nodes by their real size once it draws them; works with --file too "
                              "(flowing right, or down)")
    apply_p.add_argument("--pending", action="store_true",
                         help="Make this apply's new nodes your placeholders while you set them up: a dashed "
                              "outline in your colour, and runs skip them and what needs them. They turn normal "
                              "with --ready, when you run them, after 10 minutes without a request from you, or "
                              "when the person edits or runs one")
    apply_p.add_argument("--ready", action="append", default=[], metavar="nX",
                         help="Your placeholder is ready: it turns normal (repeatable)")
    apply_p.add_argument("--json", action="store_true", help="Print the raw result JSON")
    apply_p.add_argument("--as", dest="agent_name",
                         help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    undo_p = sub.add_parser(
        "undo",
        help="Undo your own `nebula apply` by the token it printed (parts changed or run since stay as they are)",
        description=("Undo one of your applies with the token it printed. Each part (a node it added, a param, "
                     "name or position it changed, a node or connection it removed) goes back unless someone changed "
                     "it since. A node someone else ran since (the person, another agent) stays whole, with "
                     "its params, name and input connections; your own runs don't count. Several tokens are undone in the order given (a steps plan prints them newest "
                     "first), stopping at the first one refused. Only you can use your tokens, for 60 minutes, "
                     "while the project you edited is open."),
    )
    undo_p.add_argument("tokens", nargs="+", metavar="TOKEN", help="The undo token(s) `nebula apply` printed")
    undo_p.add_argument("--json", action="store_true", help="Print the raw result JSON")
    undo_p.add_argument("--as", dest="agent_name",
                        help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    proposal_p = sub.add_parser("proposal", help="Check (or withdraw) one of your proposals")
    proposal_p.add_argument("id_or_action", help="A proposal id (p_9a1c3e02), or 'withdraw'")
    proposal_p.add_argument("proposal_id", nargs="?", help="With 'withdraw': the proposal id")
    proposal_p.add_argument("--wait", action="store_true", help="Wait for the person to accept or reject")
    proposal_p.add_argument("--timeout", type=float, default=600.0, help="With --wait, give up after this many seconds")
    proposal_p.add_argument("--json", action="store_true", help="Print the raw proposal JSON")
    proposal_p.add_argument("--as", dest="agent_name", help="Your agent name (needed to withdraw)")

    sub.add_parser("proposals", help="List proposals waiting for the person")

    # Questions for the person: agents ask, only the person answers, in Nebula.
    from .commands.questions import add_ask_arguments

    ask_p = sub.add_parser(
        "ask",
        help="Ask the person 1-5 questions only they can answer, and wait for the answers",
        description=(
            "Builder: nebula ask --question \"Which crop for the hero?\" --option Square --option Wide "
            "--question \"Anything to avoid?\" --note \"Picking the hero crop\" --wait 300. "
            "--option, --multiple and --no-text belong to the --question before them. Ask for a decision only "
            "the person can make (a direction, a name, a detail you can't find), never to announce work (that "
            "is `nebula note`); a concrete change to approve is `nebula propose`. The person sees an Update "
            "from you with Answer, may skip any question or dismiss them all. Three sets can be open per "
            "agent. Exit codes with --wait: 0 answered, 2 no answer yet, 3 dismissed, 4 withdrawn."
        ),
    )
    add_ask_arguments(ask_p)

    answers_p = sub.add_parser("answers", help="Read (or wait for) the person's answers to your questions")
    answers_p.add_argument("question_id", help="The question set's id (qs_9a1c3e02) `nebula ask` printed")
    answers_p.add_argument("--wait", type=float, metavar="SECONDS", default=0.0,
                           help="Wait this many seconds for the answers (exit 2 if none yet)")
    answers_p.add_argument("--json", action="store_true", help="Print the raw JSON")
    answers_p.add_argument("--as", dest="agent_name", help="Your agent name (only the asker reads its answers)")

    questions_p = sub.add_parser("questions", help="Withdraw one of your open question sets")
    questions_p.add_argument("action", choices=["withdraw"], help="withdraw")
    questions_p.add_argument("question_id", help="The question set's id")
    questions_p.add_argument("--as", dest="agent_name", help="Your agent name (needed to withdraw)")

    save_p = sub.add_parser("save", help="Save graph to file")
    save_p.add_argument("file", help="Output file path (JSON)")

    load_p = sub.add_parser(
        "load", help="Open a graph file (.nebula, .json or .nebula.zip) as Load canvas does",
        description="Open a graph file as the canvas's Load canvas does: a .nebula.zip's files are restored. "
                    "Under the 16 MB save limit it replaces the open project's canvas (make a new project first "
                    "to keep it); over the limit it opens as a new project named after the file (MCP: "
                    "load_graph_file).")
    load_p.add_argument("file", help="Input file path (.nebula, .json or .nebula.zip)")

    clear_p = sub.add_parser(
        "clear", help="Remove every node from the open project (needs --force when it has nodes)",
        description="Remove every node from the open project. It refuses when the project has nodes "
                    "unless you pass --force. To start fresh, run `nebula project new \"<name>\"` "
                    "instead: it keeps this project's work. With the canvas open, the person can undo "
                    "a clear (Undo, or Cmd-Z), which brings back every node, connection, name and output.")
    clear_p.add_argument("--force", action="store_true",
                         help="Clear even when the project has nodes")

    path_p = sub.add_parser("path", help="Print local file path of a node's primary image")
    path_p.add_argument("node_ref", help="Node reference (e.g. n1)")

    splat_p = sub.add_parser(
        "splat", help="Print a World output's Gaussian splat as numbers: count, bounding box, axes, size, seed (Idol)")
    splat_p.add_argument("node_ref", help="Node reference (e.g. n5)")
    splat_p.add_argument("--port", default=None, help="The World output to read, when the node has several")

    # -- Execution --
    wait_help = ("Seconds to wait before returning 'still running' (default 100). "
                 "The run keeps going either way; exit code 2 means it was still running.")
    verbose_help = ("Print every output value whole. Without it, a dict, a list or a string over 200 "
                    "characters prints as one line with its size")
    json_help = "Print the raw result JSON (the exit code is the same)"
    run_help = ("Runs with no reliable price need the person’s approval even when spending limits are off. "
                "If Nebula returns a proposal ID, check it with nebula proposal ID. Otherwise use nebula propose.")
    run_p = sub.add_parser("run", help="Execute a node and its dependencies", description=run_help)
    run_p.add_argument("node_ref", help="Node reference (e.g. n2)")
    run_p.add_argument("--wait", type=float, default=100.0, help=wait_help)
    run_p.add_argument("--verbose", action="store_true", help=verbose_help)
    run_p.add_argument("--json", action="store_true", help=json_help)

    run_all_p = sub.add_parser("run-all", help="Execute the entire graph", description=run_help)
    run_all_p.add_argument("--wait", type=float, default=100.0, help=wait_help)
    run_all_p.add_argument("--verbose", action="store_true", help=verbose_help)
    run_all_p.add_argument("--json", action="store_true", help=json_help)

    result_p = sub.add_parser("result", help="Results of a run that was still running")
    result_p.add_argument("run_id", help="Run id (printed by `nebula run`)")
    result_p.add_argument("--wait", type=float, default=0.0,
                          help="Wait up to this many seconds for it to finish (max 300)")
    result_p.add_argument("--verbose", action="store_true", help=verbose_help)
    result_p.add_argument("--json", action="store_true", help=json_help)

    cancel_p = sub.add_parser("cancel", help="Stop a run")
    cancel_p.add_argument("run_id", help="Run id (printed by `nebula run`)")

    sub.add_parser("spend", help="Show the spending limits agents work under, and what this session used")

    status_p = sub.add_parser(
        "status",
        help='Set your status line ("<text>" [--node nX], or --clear); with nothing, show the nodes\' run state',
        description=('With a line: say what you are working on, as MCP set_status does. The person sees it under '
                     'your name in the Agents panel (top of Updates), and other agents in `nebula agents`. It '
                     'lasts until you change or clear it, or until you make no call to Nebula for 10 minutes. '
                     '--node puts it on a node. A status is what you are working on and lasts; `nebula point '
                     '--say` is a passing remark at your cursor, and `nebula note` a report for the person. '
                     'Clear it when you finish (--clear). With nothing: the run state of the canvas\'s nodes.'))
    status_p.add_argument("text", nargs="?", default=None,
                          help="One line about what you're working on (140 characters at most)")
    status_p.add_argument("--node", default=None, metavar="nX", help="The node it is about (on the open canvas)")
    status_p.add_argument("--clear", action="store_true", help="Clear your status")
    status_p.add_argument("--json", action="store_true", help="Print the raw JSON")
    status_p.add_argument("--as", dest="agent_name",
                          help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    agents_p = sub.add_parser(
        "agents", help="The agents working in the open project: status, last action, what waits for the person",
        description=("The roster the person's Agents panel shows (MCP list_agents): each agent's status line, its "
                     "cursor's last action, and how many of its questions and proposals wait for the person "
                     "(counts only). Needs you first, then Working. One row per agent: the sessions "
                     "$NEBULA_AGENT_SESSION separates show as their own cursors on the person's canvas only."))
    agents_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP list_agents returns it")

    reply_p = sub.add_parser(
        "reply", help="Answer the person in the canvas's Message box (MCP reply_to_person)",
        description=("Answer a message the person sent you from the canvas's Message box (the thread in the Agent "
                     "log). They read the thread, not your terminal. --node flies your cursor to a node and shows "
                     "the reply's first sentence there. 2,000 characters at most. Every connected agent can read "
                     "the thread, as pins. Replying takes an agent token from Settings > Connect your agent: the "
                     "CLI reads NEBULA_APP_TOKEN_FILE, which the launch command nebula mcp connect claude-code "
                     "--channel prints sets for the session. From that session's shell it is the same reply as "
                     "MCP reply_to_person, and it ends the turn's protection from gated pushes the same way, so "
                     "reply when you're done."))
    reply_p.add_argument("text", help="Your answer (line breaks are kept)")
    reply_p.add_argument("--node", default=None, metavar="nX", help="A node the answer is about (on the open canvas)")
    reply_p.add_argument("--json", action="store_true", help="Print the raw JSON")
    reply_p.add_argument("--as", dest="agent_name",
                         help="Your agent name (default: $NEBULA_AGENT_NAME; in-app agents are named automatically)")

    thread_p = sub.add_parser(
        "thread", help="The canvas's Message box thread (MCP read_thread)",
        description=("The person's messages from the canvas, with the nodes they had selected and the agent each "
                     "was for, agents' replies, and the questions, proposals, Updates and pins that crossed the "
                     "channel, oldest first. Every connected agent reads it, as pins."))
    thread_p.add_argument("--limit", type=int, default=20, help="How many of the newest rows (1-300, default 20)")
    thread_p.add_argument("--json", action="store_true", help="Print it as JSON, as MCP read_thread returns it")
    thread_p.add_argument("--as", dest="agent_name",
                          help="Your agent name (default: $NEBULA_AGENT_NAME)")

    channel_p = sub.add_parser(
        "channel", help="Whether the person's canvas can reach you through the Nebula channel (MCP channel_status)",
        description=("Your channel listeners as Nebula sees them, one per session of yours: listening (Nebula "
                     "pushes the person's messages, pins and answers to it), or stopped (2 hours with nothing from "
                     "the person, or a failure; /mcp > nebula-listen > Reconnect starts it again). None means "
                     "Nebula doesn't count you as connected. Nebula can't tell whether Claude Code delivers a "
                     "push, so listening means Nebula pushes, not that the session took it."))
    channel_p.add_argument("--json", action="store_true", help="Print it as JSON (MCP channel_status's listeners)")
    channel_p.add_argument("--as", dest="agent_name",
                           help="Your agent name (default: $NEBULA_AGENT_NAME)")

    # -- Quick --
    quick_p = sub.add_parser("quick", help="One-shot: create, execute, output")
    quick_p.add_argument("node_id", help="Node definition ID")
    quick_p.add_argument("--input", action="append", nargs="*", default=[], metavar="key=value",
                         help="Input values (e.g. --input prompt='a cat')")
    quick_p.add_argument("--param", action="append", nargs="*", default=[], metavar="key=value",
                         help="Params (e.g. --param aspect_ratio=9:16)")

    upload_p = sub.add_parser(
        "upload", help="Add a local image, video, audio or document to Nebula: a copy in its output folder, "
                       "held by an Image, Video, Audio or Document Input on the canvas (do this before a "
                       "size-priced run on your own file)")
    upload_p.add_argument("file", help="The local file (PNG, JPEG, GIF, WebP, MP4, MOV, WebM, WAV, MP3, M4A, "
                                       "AAC, FLAC, Ogg, PDF or text)")
    upload_p.add_argument("--at", default=None, metavar="x,y",
                          help="Where the new node goes on the canvas, e.g. --at 820,140 or --at -200,140 "
                               "(default: right of the other nodes)")

    # -- Commons --
    commons_p = sub.add_parser("commons", help="Search, read, add to and borrow from the commons")
    csub = commons_p.add_subparsers(dest="commons_cmd", required=True)
    s = csub.add_parser("search", help="Search analyzed references")
    s.add_argument("query", nargs="?", default="")
    s.add_argument("--brand")
    s.add_argument("--filters", help="JSON object of filters")
    s.add_argument("--limit", type=int, default=10)
    g = csub.add_parser("get", help="Read one reference")
    g.add_argument("id")
    g.add_argument("--fields", help="Comma-separated field names")
    g.add_argument("--brand")
    f = csub.add_parser("fetch", help="Download reference pixels into the turn workdir")
    f.add_argument("id")
    f.add_argument("--out", help="Destination directory (default: current workdir)")
    f.add_argument("--brand")
    a = csub.add_parser("add", help="Add a reference to a collection's inbox")
    a.add_argument("source", help="A URL or local file path")
    a.add_argument("--collection", required=True)
    a.add_argument("--why", required=True)
    a.add_argument("--made-by", dest="made_by", default="unknown", choices=["human", "ai", "unknown"])
    c = csub.add_parser("comment", help="Comment on a reference")
    c.add_argument("id")
    c.add_argument("text")
    c.add_argument("--region")
    c.add_argument("--brand")
    c.add_argument("--membership", help="The collection's thread (a membership id from `get`)")
    b = csub.add_parser("borrow", help="Record an attribute borrowed from a reference")
    b.add_argument("id")
    b.add_argument("--attribute", required=True)
    b.add_argument("--value", required=True)
    b.add_argument("--used-in", dest="used_in", required=True, help='JSON, e.g. {"kind":"external","ref":"..."}')
    b.add_argument("--why", required=True)
    b.add_argument("--region")
    b.add_argument("--brand")
    csub.add_parser("status", help="Worker, meter and queue status")
    # Twins of the commons_* reads and of curation proposals.
    cl = csub.add_parser("collections", help="The collections in your scope (add takes a collection id)")
    cl.add_argument("--brand")
    bw = csub.add_parser("borrowings", help="Recorded borrowings in your scope")
    bw.add_argument("--asset", help="Only this reference's")
    bw.add_argument("--brand")
    fd = csub.add_parser("fidelity", help="Check a borrowing shows in its output, and save the result")
    fd.add_argument("borrowing_id")
    fd.add_argument("--brand")
    cc = csub.add_parser("concentration", help="How borrowings spread over references")
    cc.add_argument("--brand")
    pr = csub.add_parser("propose", help="Propose curating a reference; the person decides in the Commons")
    pr.add_argument("id", help="The reference's id")
    pr.add_argument("--edit", action="append", required=True,
                    help='JSON, repeatable: {"correction": {...}}, {"region": {...}} or {"membership": {...}}')
    pr.add_argument("--note", required=True, help="One line saying why")
    pr.add_argument("--brand")

    # -- Moodboards --
    from .commands import moodboard as moodboard_cmd
    moodboard_cmd.add_parser(sub)
    from .commands import character as character_cmd
    character_cmd.add_parser(sub)
    from .commands import style as style_cmd
    style_cmd.add_parser(sub)

    # -- Outside apps --
    from .commands import skill as skill_cmd
    skill_cmd.add_parser(sub)

    mcp_p = sub.add_parser("mcp", help="Connect an outside agent app (Hermes, Claude Code, Codex...) to Nebula's MCP server")
    mcp_sub = mcp_p.add_subparsers(dest="mcp_cmd", required=True)
    from services.agent_connect import CLIENTS

    mcp_connect_p = mcp_sub.add_parser(
        "connect", help="Add Nebula's MCP server to an app, with a token made in Settings > Connect your agent",
        description=("The token comes from Settings > Connect your agent, which saves it to a private file and "
                     "shows this command with --token-file: only the Nebula canvas you opened from the launch link "
                     "can make one. The config names that file, never the token."))
    mcp_connect_p.add_argument("client", choices=list(CLIENTS))
    mcp_connect_p.add_argument("--token-file", dest="token_file", default=None,
                               help="The token file Settings shows (default: $NEBULA_APP_TOKEN_FILE)")
    mcp_connect_p.add_argument("--paste-token", dest="paste_token", action="store_true",
                               help="Paste a token made before token files at a hidden prompt (or set "
                                    "$NEBULA_APP_TOKEN); the config then holds the token itself")
    mcp_connect_p.add_argument("--name", help="The name you gave the app in Settings (checked against the token)")
    mcp_connect_p.add_argument("--daily-usd", dest="daily_usd", type=float, default=None,
                               help="The daily limit you set in Settings (used in the steps when there's no token yet)")
    mcp_connect_p.add_argument("--print", dest="print_only", action="store_true",
                               help="Only print the config; change nothing")
    mcp_connect_p.add_argument("--yes", action="store_true", help="Apply without asking")
    mcp_connect_p.add_argument("--channel", action="store_true",
                               help="Claude Code only: write the session-only nebula-listen config "
                                    "(~/.nebula-listen.mcp.json) for the Nebula channel, with the agent token file a "
                                    "listener needs (Nebula refuses a listener with no token), and print the "
                                    "command that starts Claude Code with it")
    mcp_disconnect_p = mcp_sub.add_parser("disconnect", help="Remove Nebula's MCP server from an app")
    mcp_disconnect_p.add_argument("client", choices=list(CLIENTS))
    mcp_disconnect_p.add_argument("--yes", action="store_true", help="Apply without asking")
    mcp_disconnect_p.add_argument("--channel", action="store_true",
                                  help="Claude Code only: remove the nebula-listen config --channel wrote")

    return parser


def _flatten(items: list) -> list[str]:
    """Flatten the list-of-lists argparse produces with action='append' nargs='*'."""
    out: list[str] = []
    for item in items:
        if isinstance(item, list):
            out.extend(item)
        else:
            out.append(item)
    return out


def parse_kv_list(items: list) -> dict[str, str]:
    """Parse ['key=value', ...] into a dict. Accepts list-of-lists from argparse."""
    result: dict[str, str] = {}
    for item in _flatten(items):
        if "=" not in item:
            print(f"error: invalid key=value pair: {item}", file=sys.stderr)
            sys.exit(1)
        key, _, value = item.partition("=")
        result[key] = value
    return result


def default_url(environ: dict[str, str] | None = None, *, strict: bool = True) -> str | None:
    """$NEBULA_URL; else the address the desktop app wrote to $NEBULA_URL_FILE
    (its port changes every launch; services/backend_address.py), once the
    backend there proves it wrote the file; else :8000.

    When that check fails, exit 1, or with ``strict=False`` warn and return
    None: `nebula mcp connect` can still print a config that names the file."""
    env = os.environ if environ is None else environ
    url = env.get("NEBULA_URL", "").strip()
    if url:
        return url
    url_file = env.get("NEBULA_URL_FILE", "").strip()
    if url_file:
        from services import backend_address

        try:
            return backend_address.verified_url(url_file)
        except ValueError as exc:
            if not strict:
                print(f"warning: {exc}", file=sys.stderr)
                return None
            print(f"error: {exc}", file=sys.stderr)
            sys.exit(1)
    return "http://localhost:8000"


def _project_command(client: NebulaClient, args: argparse.Namespace) -> None:
    from .commands import projects

    if args.project_command == "new":
        return projects.run_new(client, " ".join(args.name) if args.name else None)
    if args.project_command == "open":
        return projects.run_open(client, args.project_id)
    if args.project_command == "rename":
        return projects.run_rename(client, args.project_id, " ".join(args.name), as_json=args.json)
    if args.project_command == "size":
        return projects.run_size(client, args.project_id, as_json=args.json)
    return projects.run_show(client, args.project_id, as_json=args.json)


def _subparser(parser: argparse.ArgumentParser, name: str) -> argparse.ArgumentParser:
    """A command's own parser, so its error prints its usage, not the top one."""
    for action in parser._actions:  # noqa: SLF001 - argparse keeps subparsers only here
        if isinstance(action, argparse._SubParsersAction) and name in action.choices:
            return action.choices[name]
    return parser


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    if args.command == "point" and any(value is not None for value in (
            args.moodboard, args.image, args.part, args.character, args.view, args.style)):
        # One actionable line, with that command's usage (cli/parser.py).
        point = _subparser(parser, "point")
        surfaces = (("moodboard", args.moodboard), ("character", args.character), ("style", args.style))
        for name, value in surfaces:
            if value is not None and not value.strip():
                point.error(f"--{name} needs an id or an exact name")
        given = surface_exclusive(**{f"--{name}": value for name, value in surfaces})
        if len(given) > 1:
            point.error(f"{' and '.join(given)} can't go together: point at a moodboard, a character or a style "
                        "in one call")
        if args.moodboard is None and args.image is not None:
            if given:
                point.error("--image goes with --moodboard BOARD; a character's reference view is --view N")
            point.error("--image and --part go with --moodboard BOARD (its id or exact name)")
        if args.character is None and args.view is not None:
            point.error("--view goes with --character NAME_OR_ID (its id or exact name)")
        if not given:
            point.error("--part goes with --moodboard BOARD, --character NAME_OR_ID or --style NAME_OR_ID")
        flag = given[0]
        # The same check as the route and MCP (services/cursor_actions.surface_clash), in flag words.
        clash = surface_clash(target=args.target, origin=args.origin or None)
        if "target" in clash:
            point.error(f"{flag} is a target of its own: give it or a node, port or spot "
                        f"({args.target!r}), not both")
        if "origin" in clash:
            point.error(f"--from can't go with {flag}: a drag starts at a node or a spot")
    elif args.command == "point" and args.target is None:
        # One actionable line, with that command's usage (cli/parser.py).
        if args.origin:
            _subparser(parser, "point").error("--from needs a target to drag to (n2, n2.prompt or 120,-40)")
        if not args.say.strip():
            _subparser(parser, "point").error("give a target (n2, n2.prompt or 120,-40), or only --say \"...\" "
                                              "to narrate where your cursor is")
    if args.command == "skill":
        # Installs files on this machine; needs no backend.
        from .commands import skill

        sys.exit(skill.run_install(args))
    if args.url is None and args.command:
        # mcp connect sends the token only to an address that passed the check.
        args.url = default_url(strict=args.command != "mcp")

    if not args.command:
        parser.print_help()  # starts with START_LINE (cli/parser.py)
        sys.exit(0)

    if args.command == "mcp":
        # Edits this machine's app configs; never acts as an agent's session.
        from .commands import mcp_connect

        run = mcp_connect.run_connect if args.mcp_cmd == "connect" else mcp_connect.run_disconnect
        sys.exit(run(args))

    client = NebulaClient(args.url)

    from .commands import (
        apply, canvas, character, commons, context, nodes, keys, graph, execute, moodboard, quick, path, pins,
        projects, proposals, providers, selection, spend, splat, trash, upload,
    )
    from .commands import notes as notes_cmd
    from .commands import questions as questions_cmd
    from .commands import agents as agents_cmd
    from .commands import thread as thread_cmd
    from .commands import style

    dispatch = {
        "commons": lambda: commons.run(client, args),
        "moodboard": lambda: moodboard.run(client, args),
        "character": lambda: character.run(client, args),
        "style": lambda: style.run(client, args),
        "context": lambda: context.run(client, as_json=args.json),
        "nodes": lambda: nodes.run_list(client, query=" ".join([*args.words, *([args.query] if args.query else [])]),
                                        category=args.category, show_all=args.show_all, limit=args.limit,
                                        as_json=args.json),
        "info": lambda: nodes.run_info(client, args.node_id),
        "keys": lambda: keys.run(client, as_json=args.json),
        "providers": lambda: providers.run(client, refresh=args.refresh, as_json=args.json),
        "create": lambda: graph.run_create(client, args.node_id, parse_kv_list(args.param)),
        "connect": lambda: graph.run_connect(client, args.src, args.dst),
        "set": lambda: graph.run_set(client, args.node_ref, parse_kv_list(args.params)),
        "delete": lambda: graph.run_delete(client, args.node_refs),
        "disconnect": lambda: graph.run_disconnect(client, args.src, args.dst),
        "rename": lambda: graph.run_rename(client, args.node_ref, " ".join(args.label)),
        "move": lambda: graph.run_move(client, args.moves),
        "projects": lambda: projects.run_list(client, as_json=args.json),
        "trash": lambda: trash.run(client, args),
        "project": lambda: _project_command(client, args),
        "graph": lambda: graph.run_show(client),
        "selection": lambda: selection.run(client),
        "look": lambda: canvas.run_look(client, as_json=args.json),
        "point": lambda: canvas.run_point(client, args.target, say=args.say, origin=args.origin,
                                          action=args.action, agent_name=args.agent_name,
                                          moodboard=args.moodboard, image=args.image, part=args.part,
                                          character=args.character, view=args.view, style=args.style),
        "watch": lambda: canvas.run_watch(
            client, once=args.once, timeout=args.timeout, as_json=args.json, since=args.since,
            journal=args.journal, kinds=args.kinds, include_self=args.include_self,
            agent_name=args.agent_name,
        ),
        "pins": lambda: pins.run_list(client),
        "pin": lambda: pins.run_pin(client, args),
        "reply": lambda: thread_cmd.run_reply(client, args),
        "thread": lambda: thread_cmd.run_thread(client, args),
        "channel": lambda: thread_cmd.run_channel(client, args),
        "note": lambda: notes_cmd.run_note(client, args),
        "notes": lambda: notes_cmd.run_notes(client, args),
        "propose": lambda: proposals.run_propose(client, args),
        "apply": lambda: apply.run_apply(client, args),
        "undo": lambda: apply.run_undo(client, args),
        "proposal": lambda: proposals.run_proposal(client, args),
        "proposals": lambda: proposals.run_list(client),
        "ask": lambda: questions_cmd.run_ask(client, args),
        "answers": lambda: questions_cmd.run_answers(client, args),
        "questions": lambda: questions_cmd.run_questions(client, args),
        "save": lambda: graph.run_save(client, args.file),
        "load": lambda: graph.run_load(client, args.file),
        "clear": lambda: graph.run_clear(client, force=args.force),
        "path": lambda: path.run(client, args.node_ref),
        "splat": lambda: splat.run(client, args.node_ref, args.port),
        "run": lambda: execute.run_node(client, args.node_ref, wait=args.wait, verbose=args.verbose,
                                          as_json=args.json),
        "run-all": lambda: execute.run_all(client, wait=args.wait, verbose=args.verbose, as_json=args.json),
        "result": lambda: execute.run_result(client, args.run_id, wait=args.wait, verbose=args.verbose,
                                              as_json=args.json),
        "cancel": lambda: execute.run_cancel(client, args.run_id),
        "spend": lambda: spend.run(client),
        "status": lambda: (agents_cmd.run_status(client, args) if agents_cmd.wants_status_line(args)
                           else execute.run_status(client)),
        "agents": lambda: agents_cmd.run_agents(client, args),
        "quick": lambda: quick.run(client, args.node_id,
                                   parse_kv_list(args.input), parse_kv_list(args.param)),
        "upload": lambda: upload.run(client, args.file, at=args.at),
    }

    handler = dispatch.get(args.command)
    if handler:
        scope = nullcontext()
        if os.environ.get("NEBULA_AGENT_TOKEN"):
            # The backend registry is authoritative; caller-controlled directory
            # environment variables never select an agent's workspace.
            context = client.get_agent_context()
            workspace = context.get("workspace") if isinstance(context, dict) else None
            if not isinstance(workspace, str) or not workspace or not Path(workspace).is_absolute():
                print("error: backend did not return a valid agent workspace", file=sys.stderr)
                sys.exit(1)
            from services.agent_workspaces import workspace_scope
            scope = workspace_scope(Path(workspace))
        with scope:
            code = handler()
        # Handlers that return an exit code (watch, proposals) end the process with it.
        if isinstance(code, int) and not isinstance(code, bool) and code:
            sys.exit(code)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()

import { deferredModule, lazyWithPreload } from './lazyWithPreload';
import { placeholderRunDialogModule } from './placeholderRunDialogModule';
import { projectFlowsModule, registerCardPreloads } from '../store/projectFlowsLoader';

/**
 * Projects opens before the canvas. Keep the renderer and optional panels
 * out of its first paint. scripts/check-build-budget.mjs limits the entry
 * and all chunks the page loads statically or preloads.
 *
 * Every split module is listed in `DEFERRED_MODULES` below, and
 * `tests/entrySplit.test.ts` walks the static imports of both src/main.tsx
 * and CanvasWorkspace to keep the panels out of both. Import these lazy components (or
 * their wrappers with fallbacks) instead of the modules themselves.
 *
 * New panels, menus, pickers and modals are deferred by default, so the entry
 * stops growing on its own: anything the person opens (or that shows only
 * what the socket or a fetch brings in) gets a lazyWithPreload here, a
 * preload in DEFERRED_PRELOADS (or on intent, like Paint Mask's hover), a
 * wrapper with a DeferredBoundary (components/DeferredPanels.tsx; mounted at
 * once with components/deferredAtOnce.tsx when its closed state draws
 * nothing), and its files in DEFERRED_MODULES. Code used only inside an
 * action goes through deferredModule (graphFileModule below). It stays eager
 * only if it is drawn at the first paint of the canvas or Projects home and a
 * fallback cannot hold its exact box, or if it sets up startup-time state at
 * import (a store that subscribes to the socket, a hotkey or window-event
 * listener): split that part into a small eager module (store/*, the
 * lib/heldIntents.ts pattern) and list it in tests/entrySplit.test.ts's
 * STARTUP_STATE.
 */

// Projects opens first. Warm the renderer on idle so opening a project
// normally shows its canvas on the first render.
export const DeferredCanvasWorkspace = lazyWithPreload(
  () => import('../components/CanvasWorkspace'),
  (module) => module.CanvasWorkspace,
);

// Docks, overlays and modals: rendered only once opened, preloaded on idle (or
// on intent) so the first open renders synchronously with no fallback.
export const DeferredRunHistoryPanel = lazyWithPreload(
  () => import('../components/panels/RunHistoryPanel'),
  (module) => module.RunHistoryPanel,
);

export const DeferredOnboardingOverlay = lazyWithPreload(
  () => import('../components/onboarding/OnboardingOverlay'),
  (module) => module.OnboardingOverlay,
);

// The Agent log shows on the canvas by default but isn't needed for the
// first paint; its store (store/agentLogStore.ts) is imported eagerly by
// App.tsx so no entry is missed before the panel arrives.
export const DeferredAgentLog = lazyWithPreload(
  () => import('../components/panels/AgentLog'),
  (module) => module.AgentLog,
);

// The Updates corner (PR9a; on every screen): the chip shows at
// once but isn't needed for the first paint. Its store
// (store/agentNotesStore.ts) is imported eagerly by App.tsx, so no update is
// missed before the chip arrives. The node outlines mount inside Canvas,
// beside the agent cursors.
export const DeferredAgentNotes = lazyWithPreload(
  () => import('../components/agent-notes/AgentNotesCorner'),
  (module) => module.AppAgentNotes,
);

export const DeferredAgentNoteOutlineLayer = lazyWithPreload(
  () => import('../components/agent-notes/AgentNoteOutlineLayer'),
  (module) => module.AgentNoteOutlineLayer,
);

export const DeferredConnectionPopup = lazyWithPreload(
  () => import('../components/ConnectionPopup'),
  (module) => module.ConnectionPopup,
);

export const DeferredMaskPainterModal = lazyWithPreload(
  () => import('../components/panels/MaskPainterModal'),
  (module) => module.MaskPainterModal,
);

// Node-card media viewers: only mount once a node has a mesh / world output.
// Their fallbacks (components/nodes/DeferredViewers.tsx) hold the same box.
export const DeferredMeshPreview = lazyWithPreload(
  () => import('../components/nodes/MeshPreview'),
  (module) => module.MeshPreview,
);

export const DeferredWorldPreview = lazyWithPreload(
  () => import('../components/nodes/WorldPreview'),
  (module) => module.WorldPreview,
);

// A World v2 card's "Explore in 3D" button and its viewer dialog (Idol's
// splats). Spark still loads only when the dialog opens.
export const DeferredWorldSplatPreview = lazyWithPreload(
  () => import('../components/nodes/WorldSplatPreview'),
  (module) => module.WorldSplatPreview,
);

// The Moodboard line on a node card (components/nodes/MoodboardAdapterRow.tsx
// draws its empty box until it arrives), with the adapter table's store.
export const DeferredMoodboardAdapterLine = lazyWithPreload(
  () => import('../components/nodes/MoodboardAdapterLine'),
  (module) => module.MoodboardAdapterLine,
);

// Second pass (2026-10-22). Panels and menus closed at every start: wrappers
// in components/DeferredPanels.tsx.
// The chat: mounted at once like the Agent log (it checks the agent's login
// while closed, so the first open shows the status); a chat-send that beats
// the chunk is held by the wrapper (lib/heldIntents.ts).
export const DeferredChatPanel = lazyWithPreload(
  () => import('../components/panels/ChatPanel'),
  (module) => module.ChatPanel,
);

// The node Inspector popover, with the Inspector inside: mounted on first open.
export const DeferredNodeInspectorPopover = lazyWithPreload(
  () => import('../components/panels/NodeInspectorPopover'),
  (module) => module.NodeInspectorPopover,
);

// The Assets dock (Characters · Moodboards · Styles), with its trash and move menu.
export const DeferredAssetsPanel = lazyWithPreload(
  () => import('../components/panels/AssetsPanel'),
  (module) => module.AssetsPanel,
);

// The ⌘K palette: mounted at once, draws nothing until opened; a ⌘K or a rail
// open that beats the chunk is held by the wrapper (lib/heldIntents.ts).
// The "?" dialog: the keys stay eager (components/KeyboardShortcuts.tsx), the dialog
// and the focus machinery it brings in (ModalPortal) load on first open.
export const DeferredKeyboardShortcutsDialog = lazyWithPreload(
  () => import('../components/KeyboardShortcutsDialog'),
  (module) => module.KeyboardShortcutsDialog,
);

export const DeferredCommandPalette = lazyWithPreload(
  () => import('../components/CommandPalette'),
  (module) => module.CommandPalette,
);

// Canvas overlays that draw only what the socket or a fetch brings in (an
// agent's proposal and its decision bar, pins, agent cursors); mounted at once
// inside Canvas by components/canvas/DeferredCanvasOverlays.tsx.
// Their stores stay in the entry, so nothing is missed before they arrive.
export const DeferredProposalBar = lazyWithPreload(
  () => import('../components/canvas/ProposalBar'),
  (module) => module.ProposalBar,
);

export const DeferredProposalLayer = lazyWithPreload(
  () => import('../components/canvas/ProposalLayer'),
  (module) => module.ProposalLayer,
);

export const DeferredPinLayer = lazyWithPreload(
  () => import('../components/canvas/PinLayer'),
  (module) => module.PinLayer,
);

// The note dialog and the kept-notes stack (components/canvas/PinComposer.tsx):
// both draw only after a person's action (a note opened, a send refused or
// kept), never at the first paint, so it is mounted at once and appears when
// its chunk lands. It brings the prompt dialog (PromptDialog) with it.
export const DeferredPinComposer = lazyWithPreload(
  () => import('../components/canvas/PinComposer'),
  (module) => module.PinComposer,
);

// Lays out an agent edit's new nodes once they have rendered (components/canvas/ArrangeController.tsx).
// It draws nothing and reads the arrange store (store/arrangeStore.ts, in the
// entry) when it mounts, so a request that arrives before the chunk is taken
// up as soon as the chunk lands; mounted at once inside Canvas.
export const DeferredArrangeController = lazyWithPreload(
  () => import('../components/canvas/ArrangeController'),
  (module) => module.ArrangeController,
);

export const DeferredAgentCursorLayer = lazyWithPreload(
  () => import('../components/canvas/AgentCursorLayer'),
  (module) => module.AgentCursorLayer,
);

// The screen layer (Phase 3, "Anywhere"): the cursors on every surface beside
// the canvas. Mounted once at the app root; it draws nothing until a cursor
// has a target on one, so it is in no first paint.
export const DeferredAgentScreenLayer = lazyWithPreload(
  () => import('../components/agent-cursor/AgentScreenLayer'),
  (module) => module.AgentScreenLayer,
);

// Agents on the nodes: the mark above a node an agent is on
// and the placeholder outline. It reads the roster when it mounts, so it
// draws nothing before its chunk and misses nothing.
export const DeferredAgentNodeMarkLayer = lazyWithPreload(
  () => import('../components/canvas/AgentNodeMarkLayer'),
  (module) => module.AgentNodeMarkLayer,
);

// The notice region's own notices (RegionNotices; the region itself,
// components/NoticeRegion.tsx, is a few boxes in the entry so a toast always
// has its slot): a notice arrives only after an edit, an undo or a failure,
// never at the first paint.
export const DeferredRegionNotices = lazyWithPreload(
  () => import('../components/RegionNotices'),
  (module) => module.RegionNotices,
);

// Node cards for the kinds a canvas holds only sometimes (components/canvasTypes.ts
// mounts each one through deferredAtOnce, inside its card boundary). A card
// never draws empty while its chunk loads: the canvas keeps a node back until
// its chunks have settled (lib/cardHold.ts, with the list in lib/cardChunks.ts),
// and opening a project asks for these chunks at once (DEFERRED_CARD_PRELOADS
// in store/projectFlows.ts); the idle preload below covers the rest. Model,
// reroute and Video QC cards stay in the entry; Dynamic is deferred with the
// rare kinds. A new deferred card goes in lib/cardChunks.ts too (tests/cardChunks.test.tsx
// fails if it is missing).
export const DeferredEditNode = lazyWithPreload(
  () => import('../components/nodes/EditNode'),
  (module) => module.EditNode,
);

export const DeferredRemotionNode = lazyWithPreload(
  () => import('../components/nodes/RemotionNode'),
  (module) => module.RemotionNode,
);

export const DeferredCinemaSceneNode = lazyWithPreload(
  () => import('../components/nodes/CinemaSceneNode'),
  (module) => module.CinemaSceneNode,
);

export const DeferredCharacterNode = lazyWithPreload(
  () => import('../components/nodes/CharacterNode'),
  (module) => module.CharacterNode,
);

export const DeferredCameraRigNode = lazyWithPreload(
  () => import('../components/nodes/CameraRigNode'),
  (module) => module.CameraRigNode,
);

export const DeferredReferenceSetNode = lazyWithPreload(
  () => import('../components/nodes/ReferenceSetNode'),
  (module) => module.ReferenceSetNode,
);

export const DeferredMoodboardNode = lazyWithPreload(
  () => import('../components/nodes/MoodboardNode'),
  (module) => module.MoodboardNode,
);

export const DeferredPaperSourceNode = lazyWithPreload(
  () => import('../components/nodes/PaperSourceNode'),
  (module) => module.PaperSourceNode,
);

export const DeferredDynamicNode = lazyWithPreload(
  () => import('../components/nodes/DynamicNode'),
  (module) => module.DynamicNode,
);

export const DeferredBatchNode = lazyWithPreload(
  () => import('../components/nodes/BatchNode'),
  (module) => module.BatchNode,
);

// What a finished node card shows in its result area for a Jev answer, a
// world or spatial value, or structured output (components/nodes/DeferredOutputViews.tsx
// mounts each at once; the card's own classes and size come from the
// startup-side classification, so the slot keeps its place). They draw only
// for a node that has a result; the canvas holds such a node back until the
// chunk it needs has settled (lib/cardChunks.ts asks by lib/resultViews.ts,
// the predicates the cards use); preloaded with the cards above.
export const DeferredJevResultView = lazyWithPreload(
  () => import('../components/nodes/JevResult'),
  (module) => module.JevResultView,
);

export const DeferredRepresentationViewer = lazyWithPreload(
  () => import('../components/nodes/RepresentationViewer'),
  (module) => module.RepresentationViewer,
);

export const DeferredStructuredOutputs = lazyWithPreload(
  () => import('../components/nodes/StructuredValuePreview'),
  (module) => module.StructuredOutputs,
);

/** The node-card chunks above, for the idle preload and for tests that render a card synchronously. */
export const DEFERRED_CARD_PRELOADS: readonly (() => Promise<unknown>)[] = [
  DeferredEditNode.preload,
  DeferredRemotionNode.preload,
  DeferredCinemaSceneNode.preload,
  DeferredCharacterNode.preload,
  DeferredCameraRigNode.preload,
  DeferredReferenceSetNode.preload,
  DeferredMoodboardNode.preload,
  DeferredPaperSourceNode.preload,
  DeferredBatchNode.preload,
  DeferredDynamicNode.preload,
  DeferredJevResultView.preload,
  DeferredRepresentationViewer.preload,
  DeferredStructuredOutputs.preload,
];

// The project flows start these the moment a project opens (store/projectFlowsLoader.ts).
registerCardPreloads(DEFERRED_CARD_PRELOADS);

// Graph save / open (lib/graphFile.ts): used only inside those two actions,
// so GraphFileActions.tsx awaits it at the moment of use.
export const graphFileModule = deferredModule(() => import('./graphFile'));

// Settings' writes (lib/settingsWrites.ts): the notice bar the Settings dock
// draws at once uses them only when a notice times out or Undo is pressed, so
// it awaits them at that moment; the tabs, loaded on open, import them as
// usual.
export const settingsWritesModule = deferredModule(() => import('./settingsWrites'));

// Settings' "restored at start" line (components/panels/settings/SettingsTopNotice.tsx):
// it draws only what a fetch brings in (never at the first paint), so
// Settings mounts it at once (deferredAtOnce) and it appears when it lands.
export const DeferredSettingsTopNotice = lazyWithPreload(
  () => import('../components/panels/settings/SettingsTopNotice'),
  (module) => module.SettingsTopNotice,
);

// The Settings dock (components/panels/Settings.tsx and what only it imports:
// its draft store, tab strip, notice bar and row helpers). Closed at every
// start, so it mounts on the first open and stays mounted
// (components/DeferredPanels.tsx SettingsPanel); the idle preload below brings
// it in before a person usually opens it.
export const DeferredSettings = lazyWithPreload(
  () => import('../components/panels/Settings'),
  (module) => module.Settings,
);

// jszip, for the selection toolbar's download zip (lib/canvasSelection.ts): only
// inside that action, so it loads at the moment of use, with the chunk retry.
export const jszipModule = deferredModule(() => import('jszip'));

// The dialog before the person's direct run of agents' paid placeholders:
// lib/placeholderRunDialogModule.ts, preloaded with the rest.
export { placeholderRunDialogModule } from './placeholderRunDialogModule';

/** Fetch every deferred chunk; called once the canvas is idle after first paint. */
export const DEFERRED_PRELOADS: readonly (() => Promise<unknown>)[] = [
  DeferredCanvasWorkspace.preload,
  DeferredAgentLog.preload,
  DeferredAgentNotes.preload,
  DeferredAgentNoteOutlineLayer.preload,
  DeferredRunHistoryPanel.preload,
  DeferredOnboardingOverlay.preload,
  DeferredConnectionPopup.preload,
  DeferredMeshPreview.preload,
  DeferredWorldPreview.preload,
  DeferredWorldSplatPreview.preload,
  DeferredMaskPainterModal.preload,
  DeferredMoodboardAdapterLine.preload,
  DeferredChatPanel.preload,
  DeferredNodeInspectorPopover.preload,
  DeferredAssetsPanel.preload,
  DeferredCommandPalette.preload,
  DeferredKeyboardShortcutsDialog.preload,
  DeferredProposalBar.preload,
  DeferredProposalLayer.preload,
  DeferredPinLayer.preload,
  DeferredPinComposer.preload,
  DeferredArrangeController.preload,
  DeferredAgentCursorLayer.preload,
  DeferredAgentScreenLayer.preload,
  DeferredAgentNodeMarkLayer.preload,
  DeferredRegionNotices.preload,
  graphFileModule.preload,
  settingsWritesModule.preload,
  placeholderRunDialogModule.preload,
  DeferredSettings.preload,
  DeferredSettingsTopNotice.preload,
  projectFlowsModule.preload,
  ...DEFERRED_CARD_PRELOADS,
];

/** Source paths (relative to src/) that must stay out of the startup entry. */
export const DEFERRED_MODULES: readonly string[] = [
  'components/CanvasWorkspace.tsx',
  // Node cards for the kinds a canvas holds only sometimes (components/canvasTypes.ts).
  'components/nodes/EditNode.tsx',
  'components/nodes/RemotionNode.tsx',
  'components/nodes/CinemaSceneNode.tsx',
  'components/nodes/CharacterNode.tsx',
  'components/nodes/CameraRigNode.tsx',
  'components/nodes/ReferenceSetNode.tsx',
  'components/nodes/MoodboardNode.tsx',
  'components/nodes/PaperSourceNode.tsx',
  'components/nodes/BatchNode.tsx',
  'components/nodes/DynamicNode.tsx',
  'components/nodes/JevResult.tsx',
  'components/nodes/RepresentationViewer.tsx',
  'components/nodes/StructuredValuePreview.tsx',
  'lib/settingsWrites.ts',
  // Every key's URL, notes and token instructions: Settings' rows and search read them.
  'lib/providerCatalog.ts',
  'components/panels/settings/SettingsTopNotice.tsx',
  'lib/settingsNotice.ts',
  'components/KeyboardShortcutsDialog.tsx',
  'components/PlaceholderRunDialog.tsx',
  'components/askPlaceholderRun.tsx',
  // The project store's flows (PR #199): store/projectFlowsLoader.ts.
  'store/projectFlows.ts',
  // The project requests: only the flows, the Studios and the notices send them.
  'lib/projects.ts',
  'components/panels/AgentLog.tsx',
  'components/agent-notes/AgentNotesCorner.tsx',
  'components/agent-notes/AgentNoteCard.tsx',
  'components/agent-notes/AgentNotesList.tsx',
  'components/agent-notes/AgentNoteParts.tsx',
  'components/agent-notes/AgentNoteOutlineLayer.tsx',
  // Agents on the nodes.
  'components/canvas/AgentNodeMarkLayer.tsx',
  'components/canvas/agentNodeMarks.ts',
  'components/canvas/nodeCardBox.ts',
  'components/agent-notes/AgentQuestionsForm.tsx',
  'components/agent-notes/AgentQuestionsAnswers.tsx',
  // The Agents panel: its own chunk inside the corner's.
  'components/agent-notes/AgentRoster.tsx',
  // The Needs-you rule the chip's badge shares with the panel (in the corner's chunk).
  'components/agent-notes/agentNeedsYou.ts',
  'components/agent-notes/agentRosterModel.ts',
  'components/agent-notes/agentRosterStore.ts',
  'lib/agentRoster.ts',
  'lib/agentNotesView.ts',
  'lib/agentNotesBoard.ts',
  'lib/unreadRing.ts',
  'lib/assetProposalReview.ts',
  'lib/canvasProposalReview.ts',
  'lib/goToCanvas.ts',
  'store/assetProposalReviewRequest.ts',
  'components/panels/RunHistoryPanel.tsx',
  'components/onboarding/OnboardingOverlay.tsx',
  'components/ConnectionPopup.tsx',
  'components/panels/MaskPainterModal.tsx',
  // The mask painter's wrapper and the shell it draws while its chunk loads.
  'components/panels/DeferredMaskPainter.tsx',
  'components/nodes/MeshPreview.tsx',
  'components/nodes/WorldPreview.tsx',
  'components/nodes/WorldSplatPreview.tsx',
  'components/nodes/MoodboardAdapterLine.tsx',
  'lib/moodboardAdapters.ts',
  'store/moodboardAdapterStore.ts',
  // The Settings dock and what only it imports; its tabs load with their own dynamic import (Settings.tsx).
  'components/panels/Settings.tsx',
  'store/settingsDraftStore.ts',
  'components/panels/settings/SettingsTabs.tsx',
  'components/panels/settings/SettingsNoticeBar.tsx',
  'components/panels/settings/rowHelpers.ts',
  'components/panels/settings/PersonalAgentsSection.tsx',
  // Second pass (2026-10-22, docs/notes/2026-10-22-perf-entry-split-2.md).
  // Chat: closed at every start; its chat-send listener stays eager
  // (lib/heldIntents.ts holds a send until the panel is in).
  'components/panels/ChatPanel.tsx',
  'components/panels/ChatModelPicker.tsx',
  'components/panels/PermissionCard.tsx',
  'components/panels/PersonalAgentWarning.tsx',
  'lib/chatCancellation.ts',
  'lib/commonsChatAuthority.ts',
  'lib/personalAgentsEvents.ts',
  // The node Inspector: hidden at every start, opens on a node's intent.
  'components/panels/NodeInspectorPopover.tsx',
  'components/panels/Inspector.tsx',
  'components/panels/StoredAssetPicker.tsx',
  'components/panels/JevResultDetails.tsx',
  'lib/makerSizes.ts',
  // The Assets dock: closed at every start (the rail opens it).
  'components/panels/AssetsPanel.tsx',
  'components/asset-trash/AssetTrash.tsx',
  'components/asset-move/AssetMoveMenu.tsx',
  'lib/createPresets.ts',
  'lib/assetMove.ts',
  'store/assetStudioDraftStore.ts',
  'hooks/useAssetDelete.ts',
  // The command palette: drawn only once ⌘K or the rail opens it.
  'components/CommandPalette.tsx',
  'lib/commandPalette.ts',
  // Graph save / open: imported at the moment of use (GraphFileActions.tsx).
  'lib/graphFile.ts',
  // Canvas overlays that draw only what the socket or a fetch brings in, so
  // nothing they show can be on screen at the first paint.
  'components/canvas/ProposalBar.tsx',
  'components/canvas/ProposalLayer.tsx',
  'components/canvas/CanvasUndoNotice.tsx',
  'components/canvas/StudioNotice.tsx',
  'components/canvas/DeferredRunNotice.tsx',
  'components/RegionNotices.tsx',
  'hooks/useProposalReadiness.ts',
  'components/canvas/PinLayer.tsx',
  'components/canvas/PinComposer.tsx',
  'components/canvas/AgentCursorLayer.tsx',
  'components/canvas/ArrangeController.tsx',
  // The cursors' shared view and field, and the screen layer (Phase 3).
  'components/agent-cursor/AgentCursorField.tsx',
  'components/agent-cursor/AgentScreenLayer.tsx',
  'lib/agentCursorSpringVars.ts',
  'lib/agentCursorOutlines.ts',
  // The agent cursor's motion and look, only in the cursor layer's chunk.
  'lib/agentCursorPlanner.ts',
  'lib/agentCursorLook.ts',
  // Phase 2's expression, default lines, field marks and tuning (lazy too).
  'lib/agentCursorExpression.ts',
  'lib/agentCursorSays.ts',
  'lib/agentCursorField.ts',
  'lib/agentCursorTuning.ts',
  // The surface the cursor is drawn on (Phase 3): the canvas's space reads React Flow.
  'lib/agentCursorSpace.ts',
  'lib/agentAnchorResolve.ts',
  'lib/agentSurfaces.ts',
  'lib/agentSurfaceGone.ts',
  'store/studioCharacterStore.ts',
  'lib/agentBoardView.ts',
  'lib/agentLauncherDots.ts',
  'lib/agentEdgeChips.ts',
  'lib/agentChipChrome.ts',
  'lib/agentChipPress.ts',
  'components/canvas/CanvasEdgeChips.tsx',
  'lib/agentCursorLayerOf.ts',
  'lib/agentCursorHandoff.ts',
  'lib/agentCursorPark.ts',
  // Its store: the normalising and the replay load with their readers; the
  // entry keeps only the socket feed (store/agentPresenceFeed.ts).
  'store/agentPresenceStore.ts',
];

import { useCanvasRequested } from './lib/canvasReady';
import { lazy, Suspense, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { DeferredBoundary } from './components/DeferredBoundary';
// Pins and proposals subscribe to the socket before the first project opens.
import './store/canvasPinsStore';
import './store/canvasProposalsStore';
import { CanvasTabs } from './components/CanvasTabs';
import { NoticeRegion } from './components/NoticeRegion';
// Closed or empty at the first paint, loaded after it (lib/deferredChunks.ts).
import {
  AgentLog, AgentNotes, AssetsPanel, ChatPanel, CommandPalette, NodeInspectorPopover, OnboardingOverlay, RunHistoryPanel, SettingsPanel,
} from './components/DeferredPanels';
import { AgentScreenLayer } from './components/DeferredScreenOverlays';
import { GraphFileActions } from './components/GraphFileActions';
import { WorkspaceRail } from './components/WorkspaceRail';
import { ChatLauncher } from './components/ChatLauncher';
// The Agent log's store collects every agent's actions from page load, even
// before the panel mounts (store/agentLogStore.ts subscribes at import).
import './store/agentLogStore';
// The same for Updates (store/agentNotesStore.ts): the corner is deferred,
// its store counts from the first socket message.
import './store/agentNotesStore';
// Questions agents asked (store/agentQuestionsStore.ts): the form is deferred
// with the corner; the store keeps every set and its key from hello on.
import './store/agentQuestionsStore';
// The Message box's thread and listeners: fed from load, as the log's store.
import './store/personThreadStore';
import { ConnectionBanner } from './components/ConnectionBanner';
import { firstLoadWaiting as firstLoadWaitingNow } from './components/projects/homeLine';
import { PersonRequiredBanner } from './components/PersonRequiredBanner';
import { ProviderRecoveryStatus } from './components/ProviderRecoveryStatus';
import { startWorkingBadge } from './lib/jobNotifications';
import { DeferredCanvasWorkspace, DEFERRED_PRELOADS } from './lib/deferredChunks';
import { preloadAll, whenIdle } from './lib/lazyWithPreload';
import { getSettings } from './lib/api';
import { applySavedRunCostConfirm } from './lib/runCostConfirm';
import { getKreaConnection, normalizeKreaMode, nodeKeyStatus } from './lib/kreaConnection';
import { useUIStore } from './store/uiStore';
import { usePricingStore } from './store/pricingStore';
import { useGraphStore } from './store/graphStore';
import { StudioBoundary } from './components/StudioBoundary';
import { nodeDataProblem, type StudioScreen } from './lib/studioBoundary';
import { useCommonsCapability } from './hooks/useCommonsCapability';
import { useZoomManifest } from './hooks/useZoomManifest';
import { useMoodboardDeepLink } from './hooks/useMoodboardDeepLink';
import { NODE_DEFINITIONS } from './constants/nodeDefinitions';
import { ProjectCoordinator } from './components/projects/ProjectCoordinator';
import { ProjectSwitchToast } from './components/projects/ProjectSwitchToast';
import { ProjectHome } from './components/projects/ProjectHome';
// Asset proposals (a pinned cover, a board's “Moodboard notes to generators”) reach this tab on any screen.
import './store/assetProposalsSocket';
import './store/settingsChangedSocket';
import { useHomeSettingsDock } from './components/projects/useHomeSettingsDock';
import { projectErrorDetails, projectRetryOffer, projectRetryPersonOnly, reopenHoldNow as readReopenHold, subscribeReopenHold, useProjectStore, watchOpenHold } from './store/projectStore';
import { projectFlowsModule } from './store/projectFlowsLoader';
import './App.css';
import './styles/layouts.css';
// The single supported appearance is available to every workspace.
import './styles/slava-restraint.css';
// One disabled look for every button, whatever the reason (design).
import './styles/disabled-buttons.css';
import './styles/agent-name.css';

// Alternate studios carry large, view-specific dependencies (Remotion,
// timeline editors, brand demos). Keep the canvas startup path lean and load
// each studio only when the user opens it.
const EditorView = lazy(() =>
  import('./components/editor/EditorView').then((module) => ({ default: module.EditorView })),
);
const RemotionEditorView = lazy(() =>
  import('./components/video-editor/RemotionEditorView').then((module) => ({
    default: module.RemotionEditorView,
  })),
);
const CinemaStudioView = lazy(() =>
  import('./components/cinema-studio/CinemaStudioView').then((module) => ({
    default: module.CinemaStudioView,
  })),
);
const CharacterStudioView = lazy(() =>
  import('./components/character-studio/CharacterStudioView').then((module) => ({
    default: module.CharacterStudioView,
  })),
);
const MoodboardStudioView = lazy(() =>
  import('./components/moodboard-studio/MoodboardStudioView').then((module) => ({
    default: module.MoodboardStudioView,
  })),
);
const CreateView = lazy(() =>
  import('./components/create-studio/CreateView').then((module) => ({ default: module.CreateView })),
);
const BrandShowcaseView = lazy(() =>
  import('./components/brand/BrandShowcaseView').then((module) => ({
    default: module.BrandShowcaseView,
  })),
);

const CommonsView = lazy(() =>
  import('./components/commons/CommonsView').then((module) => ({ default: module.CommonsView })),
);
const CommonsOffView = lazy(() =>
  import('./components/commons/CommonsOffView').then((module) => ({ default: module.CommonsOffView })),
);

/** The pictures a project's cover can be (Projects home asks when the person opens the picker). */
const loadCoverChoices = (id: string) => projectFlowsModule.load().then((flows) => flows.listCoverChoices(id));

/** Headless component that wires the zoom-manifest recorder. Lives inside
 * ReactFlowProvider because the hook uses `useReactFlow` for node lookups. */
function ZoomManifestRecorder() {
  useZoomManifest();
  return null;
}

/** A studio inside its boundary (PR #198): one that can't render shows the
 * contained line (design) and Back to canvas instead of blanking the app.
 * Keyed by screen and node, so opening another starts clean. */
function StudioScreenBoundary({ screen, children }: { screen: StudioScreen; children: ReactNode }) {
  const nodeId = useUIStore((s) => (screen === 'cinema-editor' ? s.cinemaEditorNodeId
    : screen === 'remotion-editor' ? s.remotionEditorTargetNodeId : screen === 'editor' ? s.editorTargetNodeId : null));
  const label = useGraphStore((s) => (nodeId ? s.nodes.find((node) => node.id === nodeId)?.data.label ?? null : null));
  // The data check for the node the studio edits (Cinema, the video editor,
  // the composition editor): "missing or damaged" only when it names a field.
  // A node that's gone is missing (design: the code knows which).
  const problem = () => {
    if (!nodeId) return null;
    const node = useGraphStore.getState().nodes.find((candidate) => candidate.id === nodeId);
    return node ? nodeDataProblem(node.data) : { field: 'node', state: 'missing' as const };
  };
  return (
    <StudioBoundary key={`${screen}:${nodeId ?? ''}`} studio={screen} node={nodeId ? { id: nodeId, label } : null}
      problem={problem}>
      {children}
    </StudioBoundary>
  );
}

export default function App() {
  useCommonsCapability();
  const credentialCache = useUIStore((s) => s.settingsCache);
  const settingsVisible = useUIStore((s) => s.panels.settings.visible
    && (s.viewMode === 'canvas' || s.viewMode === 'create'));
  const settingsCacheRequest = useRef(0);
  // List prices for the Run estimate and the cost confirm, fetched once.
  useEffect(() => { void usePricingStore.getState().load(); }, []);

  // Run history, the tour, the chat, the Inspector, the palette, the mask
  // painter, the node mesh / world viewers and more live outside the startup
  // entry (lib/deferredChunks.ts). Fetch them once the first paint is done so
  // a later first open never waits on the network.
  useEffect(() => whenIdle(() => preloadAll(DEFERRED_PRELOADS)), []);

  // Fetch settings on mount to populate the API key cache used for warning badges
  useEffect(() => {
    let cancelled = false;
    const request = ++settingsCacheRequest.current;
    const initialCache = useUIStore.getState().settingsCache;
    getSettings()
      .then((settings) => {
        if (!cancelled) applySavedRunCostConfirm(settings);
        const currentCache = useUIStore.getState().settingsCache;
        if (cancelled || request !== settingsCacheRequest.current
          || currentCache.apiKeys !== initialCache.apiKeys
          || currentCache.kreaConnectionMode !== initialCache.kreaConnectionMode) return;
        const apiKeys = (settings.apiKeys ?? {}) as Record<string, string>;
        useUIStore.getState().setSettingsCache(apiKeys, normalizeKreaMode(settings.kreaConnectionMode));
      })
      .catch((err) => console.warn('Failed to load settings for key check:', err));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initialConnection = useUIStore.getState().settingsCache.kreaConnection;
    getKreaConnection().then((connection) => {
      if (!cancelled && useUIStore.getState().settingsCache.kreaConnection === initialConnection) {
        useUIStore.getState().setKreaConnection(connection);
      }
    }).catch(() => {
      if (!cancelled && useUIStore.getState().settingsCache.kreaConnection === initialConnection) {
        useUIStore.getState().setKreaConnection({ status: 'error' });
      }
    });
    return () => { cancelled = true; };
  }, []);

  // The Settings card polls while open; keep pending consent alive when closed.
  useEffect(() => {
    const connection = credentialCache.kreaConnection;
    if (settingsVisible || connection?.status !== 'connecting') return;
    let cancelled = false;
    const stillCurrent = () => !cancelled
      && useUIStore.getState().settingsCache.kreaConnection === connection;
    const timer = window.setTimeout(() => {
      getKreaConnection().then((state) => {
        if (stillCurrent()) useUIStore.getState().setKreaConnection(state);
      }).catch(() => {
        if (stillCurrent()) useUIStore.getState().setKreaConnection({ status: 'error' });
      });
    }, 2000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [credentialCache.kreaConnection, settingsVisible]);

  // Connection readiness only changes warnings, never node parameters or runs.
  useEffect(() => {
    const nodes = useGraphStore.getState().nodes;
    const updated = nodes.map((node) => {
      const keyStatus = nodeKeyStatus(NODE_DEFINITIONS[node.data.definitionId], node.data.params, credentialCache);
      return node.data.keyStatus === keyStatus ? node : { ...node, data: { ...node.data, keyStatus } };
    });
    if (updated.some((node, index) => node !== nodes[index])) useGraphStore.setState({ nodes: updated });
  }, [credentialCache]);

  // Re-check all node key statuses whenever settings are saved
  useEffect(() => {
    let cancelled = false;
    function handleSettingsSaved() {
      const request = ++settingsCacheRequest.current;
      const initialCache = useUIStore.getState().settingsCache;
      getSettings()
        .then((settings) => {
          if (!cancelled) applySavedRunCostConfirm(settings);
          const currentCache = useUIStore.getState().settingsCache;
          if (cancelled || request !== settingsCacheRequest.current
            || currentCache.apiKeys !== initialCache.apiKeys
            || currentCache.kreaConnectionMode !== initialCache.kreaConnectionMode) return;
          const apiKeys = (settings.apiKeys ?? {}) as Record<string, string>;
          useUIStore.getState().setSettingsCache(apiKeys, normalizeKreaMode(settings.kreaConnectionMode));
        })
        .catch(console.warn);
    }

    window.addEventListener('nebula:settings-saved', handleSettingsSaved);
    // The placeholder run dialog reads the keys again before it prices a run
    // (store/graphStore.ts refreshSettingsCache).
    window.addEventListener('nebula:settings-refresh', handleSettingsSaved);
    return () => {
      cancelled = true;
      window.removeEventListener('nebula:settings-saved', handleSettingsSaved);
      window.removeEventListener('nebula:settings-refresh', handleSettingsSaved);
    };
  }, []);

  // Hash route for the Dynamic Mark showcase. `#brand` (or `#dynamic-mark`)
  // opens the standalone brand demo surface; clearing the hash leaves it.
  // Kept out of the product toolbar on purpose — it's a reference/demo page.
  useEffect(() => {
    const BRAND_HASHES = new Set(['#brand', '#dynamic-mark']);
    const sync = () => {
      const ui = useUIStore.getState();
      const wantShowcase = BRAND_HASHES.has(window.location.hash);
      if (wantShowcase && ui.viewMode !== 'brand-showcase') {
        ui.enterBrandShowcase();
      } else if (!wantShowcase && ui.viewMode === 'brand-showcase') {
        ui.exitBrandShowcase();
      }
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  // `#moodboard/<id>` opens Moodboard Studio on that board, and follows the
  // board the Studio shows. After the brand route, so its hashchange runs first.
  useMoodboardDeepLink();

  // Job-notification "working" tab badge: flash the title while a run is in
  // flight and the tab is backgrounded. Completion notifications fire from the store.
  useEffect(() => {
    const unsub = useGraphStore.subscribe((s, p) => {
      if (s.isExecuting && !p.isExecuting) startWorkingBadge();
    });
    const onVis = () => {
      if (document.hidden && useGraphStore.getState().isExecuting) startWorkingBadge();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const projects = useProjectStore();
  const viewMode = useUIStore((s) => s.viewMode);
  const assetsPanelVisible = useUIStore((s) => s.panels.assets.visible);

  const commonsEnabled = useUIStore((s) => s.commonsEnabled);
  // PR #204 (design): a tab opened on the Commons while the backend runs without it
  // opens to the Commons-off view, over whichever screen it would have shown (the Projects home
  // after a reload). Nothing of the canvas's or a project's mounts behind it.
  const commonsOffRoute = useUIStore((s) => s.commonsOffShown) && !commonsEnabled;
  const isHome = projects.screen === 'home' && viewMode !== 'brand-showcase' && !commonsOffRoute;
  const isCommons = commonsOffRoute || (!isHome && viewMode === 'commons' && commonsEnabled);
  const isCanvas = !isHome && !commonsOffRoute && (viewMode === 'canvas' || (viewMode === 'commons' && !commonsEnabled));
  useCanvasRequested(isCanvas);
  const isRemotion = viewMode === 'remotion-editor';
  const isCinema = viewMode === 'cinema-editor';
  const isCharacter = viewMode === 'character-editor';
  const isMoodboard = viewMode === 'moodboard-editor';
  const isCreate = viewMode === 'create';
  const isBrandShowcase = viewMode === 'brand-showcase';
  const homeSettings = useHomeSettingsDock(isHome);
  // The open project's reopen in place that can't go yet (a run, a World Labs
  // hold) says when it can, under its card. The card's lock line goes the
  // moment the hold ends (design).
  const reopenHoldNow = useSyncExternalStore(subscribeReopenHold, readReopenHold);
  // While Projects shows, Nebula's verdict on that reopen is kept current: the
  // lock is Nebula's own, read before the press.
  useEffect(() => (isHome ? watchOpenHold() : undefined), [isHome]);

  // Design: the first load found no server (trying again, or out of tries): its line shows on Projects.
  const firstLoadWaiting = firstLoadWaitingNow(projects);
  let mainView;
  if (isHome) {
    mainView = <ProjectHome projects={projects.projects} loading={projects.loading} busy={projects.busy} workLoaded={projects.initialized}
      serverWaiting={firstLoadWaiting}
      error={projects.error} errorDetails={projectErrorDetails(projects)} onCreate={(name) => void projects.createProject(name)}
      onOpen={(id) => void projects.open(id)} onRename={(id, name) => void projects.rename(id, name)}
      onDelete={(id) => void projects.remove(id)} trash={projects.trash} lastDeleted={projects.lastDeleted}
      onRestore={(id, from) => void projects.restore(id, from)} onPurge={(id) => void projects.purge(id)}
      onEmptyTrash={() => void projects.emptyTrash()} onDismissUndo={projects.dismissUndo}
      onRetry={() => void projects.retry()} retry={projectRetryOffer(projects)} retryPersonOnly={projectRetryPersonOnly(projects)}
      openFollowedName={projects.errorRetry?.action === 'openFollowed' ? projects.errorRetry.name : null}
      reopenHold={reopenHoldNow} settingsOpen={homeSettings.open} onToggleSettings={homeSettings.toggle}
      loadCoverChoices={loadCoverChoices} onPinCover={(id, url) => void projects.pinCover(id, url)}
      unsavedEdits={projects.unsavedEdits} editsSavedAs={projects.editsSavedAs}
      onDownloadEdits={() => void projects.downloadUnsavedEdits()}
      onContinueWithoutEdits={() => void projects.continueWithoutEdits()}
      catalogRestore={projects.catalogRestore} onDismissCatalogRestore={projects.dismissCatalogRestore} projectLimit={projects.projectLimit}
      canvasNotFiled={projects.canvasNotFiled} canvasSaved={projects.canvasSaved} onDismissCanvasSaved={projects.dismissCanvasSaved}
      editsRecoveredAs={projects.editsRecoveredAs} onDismissEditsRecovered={projects.dismissEditsRecovered}
      agentClosedNote={projects.agentClosedNote} onDismissAgentClosedNote={projects.dismissAgentClosedNote}
      canvasHeldUnreadable={projects.canvasHeldUnreadable}
      onDismissCanvasHeldUnreadable={projects.dismissCanvasHeldUnreadable}
      copyNotice={projects.copyNotice} onRestoreCopy={() => void projects.restoreCopyNotice()}
      onDismissCopy={projects.dismissCopyNotice} onOpenCopy={() => void projects.openCopyNotice()} />;
  } else if (isCanvas) {
    mainView = (
      <DeferredBoundary
        chunk={DeferredCanvasWorkspace}
        failed={({ retry, retrying }) => (
          <div className="workspace-loading workspace-loading--failed" role="alert">
            {DeferredCanvasWorkspace.isLoaded() ? (
              <>Nebula couldn’t display the canvas. Return to Projects and reopen it.</>
            ) : (
              <>
                Nebula couldn’t load the canvas.
                <button type="button" onClick={retry} disabled={retrying}>
                  {retrying ? 'Trying again…' : 'Try again'}
                </button>
              </>
            )}
          </div>
        )}
      >
        <DeferredCanvasWorkspace />
      </DeferredBoundary>
    );
  } else if (isCommons) {
    mainView = commonsOffRoute ? <CommonsOffView /> : <CommonsView />;
  } else if (isBrandShowcase) {
    mainView = <BrandShowcaseView />;
  } else if (isRemotion) {
    mainView = <RemotionEditorView />;
  } else if (isCinema) {
    mainView = <CinemaStudioView />;
  } else if (isCharacter) {
    mainView = <CharacterStudioView />;
  } else if (isMoodboard) {
    mainView = <MoodboardStudioView />;
  } else if (isCreate) {
    mainView = <CreateView />;
  } else {
    mainView = <EditorView />;
  }
  if (!isHome && !isCanvas) {
    const screen: StudioScreen = isCommons ? 'commons' : isBrandShowcase ? 'brand-showcase' : isRemotion ? 'remotion-editor'
      : isCinema ? 'cinema-editor' : isCharacter ? 'character-editor' : isMoodboard ? 'moodboard-editor'
        : isCreate ? 'create' : 'editor';
    mainView = <StudioScreenBoundary screen={screen}>{mainView}</StudioScreenBoundary>;
  }

  return (
    <ReactFlowProvider>
      <ConnectionBanner placement={isHome ? 'home' : isCanvas ? 'workspace' : 'studio'} />
      <PersonRequiredBanner />
      {/* The World Labs notice; the held-reopen line it clears is its second line (design). */}
      <ProviderRecoveryStatus reopenLine={isCanvas && projects.heldReopenLine?.place === 'worldLabsNotice'
        ? { line: projects.heldReopenLine.line, onDismiss: projects.dismissHeldReopenLine } : null} />
      <ProjectCoordinator />
      <ProjectSwitchToast />
      {!isHome && !commonsOffRoute && <GraphFileActions />}
      {!isHome && !commonsOffRoute && <ZoomManifestRecorder />}
      {isCanvas && <CanvasTabs />}
      <Suspense
        fallback={(
          <div className="workspace-loading" role="status" aria-live="polite">
            Loading workspace…
          </div>
        )}
      >
        {mainView}
      </Suspense>
      {/* Canvas chrome stays scoped; Settings and Chat are shared workspace docks. */}
      {isCanvas && assetsPanelVisible && <AssetsPanel />}
      {isCanvas && <RunHistoryPanel />}
      {isCanvas && <NodeInspectorPopover />}
      {!isHome && !isBrandShowcase && !commonsOffRoute && (
        <div className={`workspace-overlays${isCanvas ? '' : ' workspace-overlays--studio'}${isCommons ? ' workspace-overlays--hidden' : ''}`} inert={isCommons}>
          <SettingsPanel />
          <ChatPanel />
        </div>
      )}
      {isHome && <div className="workspace-overlays workspace-overlays--home"><SettingsPanel /></div>}
      {isCanvas && <WorkspaceRail />}
      {isCanvas && <ChatLauncher />}
      {isCanvas && <AgentLog />}
      {/* Updates on every screen, with the open project's list; one mount, so
          the list, the card and the count carry across screens. */}
      {!isBrandShowcase && <AgentNotes />}
      {/* The agent cursors on the surfaces beside the canvas (PR #233): above
          the docks, below modals and the notice region. */}
      {!isHome && !isBrandShowcase && <AgentScreenLayer canvasMounted={isCanvas} />}
      {!isHome && !isBrandShowcase && !isCommons && <CommandPalette />}
      {/* The app's one notice region, above every panel and Studio (design,
          2026-10-23): the canvas's notices with their Undo or Redo and the
          proposal bar, the written lines on the other screens, and every
          toast on every screen ("One region, one stack, and nothing else
          draws toasts"). One mount, beside the screens. */}
      <NoticeRegion screen={isCanvas ? 'canvas' : isHome || isBrandShowcase ? 'home' : 'studio'} />
      {isCanvas && <OnboardingOverlay />}
    </ReactFlowProvider>
  );
}

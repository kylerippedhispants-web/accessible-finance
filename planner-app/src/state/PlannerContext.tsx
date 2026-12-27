import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '../auth/AuthContext';
import { validateNumberFields } from '../components/FormFields';
import type { FinancialPlan, PlanScenario } from '../domain';
import {
  createBlankPlan,
  createDemoSnapshot,
  type DemoPresetId,
  type PlannerSnapshot,
} from '../data/demoPlan';
import {
  CloudRepositoryError,
  loadPlannerRevision,
  loadPlannerSnapshot,
  savePlannerSnapshot,
} from '../data/supabaseRepository';
import { formatValidationError, plannerSnapshotSchema } from '../validation/planSchemas';
import { downloadPlanExport } from '../data/planTransfer';

export type PlannerMode = 'demo' | 'cloud';
export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error';
export type SyncState = 'idle' | 'checking' | 'synced' | 'pending' | 'error';

interface PlannerContextValue {
  mode: PlannerMode | null;
  snapshot: PlannerSnapshot | null;
  loading: boolean;
  loadError?: string;
  onboardingRequired: boolean;
  dirty: boolean;
  hasSuspendedCloudDraft: boolean;
  exportSuspendedCloudDraft: () => boolean;
  offline: boolean;
  syncState: SyncState;
  checkForUpdates: () => Promise<void>;
  saveState: SaveState;
  saveMessage?: string;
  startDemo: (preset?: DemoPresetId) => void;
  exitDemo: () => void;
  updatePlan: (updater: (plan: FinancialPlan) => FinancialPlan) => void;
  replaceSnapshot: (snapshot: PlannerSnapshot) => void;
  setScenarios: (scenarios: PlanScenario[]) => void;
  save: (snapshot?: PlannerSnapshot) => Promise<boolean>;
  completeOnboarding: (plan: FinancialPlan) => Promise<boolean>;
  retryCloudLoad: () => void;
  discardAndReloadCloud: () => void;
}

interface SuspendedCloudDraft {
  userId: string;
  snapshot: PlannerSnapshot;
  lastSaved: PlannerSnapshot | null;
  revision: number | null;
  onboardingRequired: boolean;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);
const DEMO_STORAGE_KEY = 'accessibleFinancePlannerDemoV1';

// Some edits are local to a screen until applied. A clean snapshot alone cannot
// tell us whether it is safe to replace the inputs underneath an editor.
function hasOpenDraft(): boolean {
  return Boolean(document.querySelector([
    '[data-planner-draft="true"]', 'dialog[open]', '.entity-editor', '.scenario-inline-rename',
    '.scenario-editor', '.scenario-preview-banner', '.money-page .money-turn',
    'input[data-number-field]:invalid', '#planner-main [aria-invalid="true"]',
    '#planner-main input[type="file"]:disabled', '#planner-main :is(input,textarea,select):focus',
  ].join(',')) || document.querySelector<HTMLTextAreaElement>('#money-question')?.value);
}

function readDemoSnapshot(): PlannerSnapshot | null {
  try {
    const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = plannerSnapshotSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeDemoSnapshot(snapshot: PlannerSnapshot): boolean {
  try {
    sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

function removeDemoSnapshot(): void {
  try {
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Demo mode still works in memory when browser storage is unavailable.
  }
}

function userFirstName(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object') return '';
  const value = (metadata as Record<string, unknown>).first_name;
  return typeof value === 'string' ? value.slice(0, 80) : '';
}

function cloudLoadMessage(error: unknown): string {
  if (!(error instanceof CloudRepositoryError)) {
    return 'Your cloud plan could not be safely loaded. No data was changed. Try again or sign out.';
  }
  switch (error.code) {
    case 'offline':
      return 'You appear to be offline. Reconnect, then try loading your cloud plan again.';
    case 'session_expired':
      return 'Your secure session expired. Sign in again to load your cloud plan.';
    case 'invalid_data':
      return 'Your cloud plan contains data this version cannot safely open. No data was changed.';
    case 'not_configured':
      return 'Cloud saving is not configured for this deployment. You can still use Demo Mode.';
    default:
      return 'Your cloud plan could not be safely loaded. No data was changed. Try again or sign out.';
  }
}

function cloudSaveMessage(error: unknown): { state: SaveState; message: string } {
  if (!(error instanceof CloudRepositoryError)) {
    return {
      state: 'error',
      message: 'We could not save your latest changes. They are still open on this page.',
    };
  }
  switch (error.code) {
    case 'offline':
      return {
        state: 'offline',
        message: 'You are offline. Your changes remain open; reconnect and choose Save changes.',
      };
    case 'conflict':
      return {
        state: 'conflict',
        message: 'This plan changed in another session. Export this draft if needed, then reload the cloud copy.',
      };
    case 'session_expired':
      return {
        state: 'error',
        message: 'Your secure session expired. Your changes remain open; sign in again before saving.',
      };
    case 'capacity':
      return {
        state: 'error',
        message: 'This plan is too large to save safely. Remove some entries or scenarios, then try again.',
      };
    case 'invalid_data':
      return {
        state: 'error',
        message: 'The plan contains a value that cloud storage cannot safely accept. Review the highlighted fields.',
      };
    case 'not_configured':
      return {
        state: 'error',
        message: 'Cloud saving is not configured for this deployment. Your changes remain open.',
      };
    default:
      return {
        state: 'error',
        message: 'We could not save your latest changes. They are still open on this page. Try again shortly.',
      };
  }
}

export function PlannerProvider({ children }: PropsWithChildren) {
  const auth = useAuth();
  const initialDemo = useMemo(() => readDemoSnapshot(), []);
  const [manualMode, setManualMode] = useState<PlannerMode | null>(initialDemo ? 'demo' : null);
  const [snapshot, setSnapshot] = useState<PlannerSnapshot | null>(initialDemo);
  const [loading, setLoading] = useState(false);
  const [activeCloudUserId, setActiveCloudUserId] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [onboardingRequired, setOnboardingRequired] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [suspendedDraftAvailable, setSuspendedDraftAvailable] = useState(false);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState<string>();
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const syncRequestRef = useRef<symbol | null>(null);
  const manualModeRef = useRef<PlannerMode | null>(initialDemo ? 'demo' : null);
  const onboardingRequiredRef = useRef(false);
  const snapshotRef = useRef<PlannerSnapshot | null>(initialDemo);
  const lastSavedRef = useRef<PlannerSnapshot | null>(initialDemo);
  const dirtyRef = useRef(false);
  const revisionRef = useRef<number | null>(null);
  const editSequenceRef = useRef(0);
  const loadGenerationRef = useRef(0);
  const activeCloudUserRef = useRef<string | undefined>(undefined);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);
  const conflictBlockedRef = useRef(false);
  const suspendedDraftRef = useRef<SuspendedCloudDraft | undefined>(undefined);
  const suspendedExportEligibleRef = useRef<SuspendedCloudDraft | undefined>(undefined);
  const backedUpSuspendedDraftRef = useRef<SuspendedCloudDraft | undefined>(undefined);

  const userId = auth.user?.id;
  // Token refreshes can change metadata without changing who is signed in.
  // A first-name update must not reload the plan or reset in-progress changes.
  const firstNameRef = useRef('');
  useEffect(() => {
    firstNameRef.current = userFirstName(auth.user?.user_metadata);
  }, [auth.user?.user_metadata]);
  const mode: PlannerMode | null = userId ? 'cloud' : manualMode;
  const effectiveLoading = loading || Boolean(userId && activeCloudUserId !== userId);
  const hasSuspendedCloudDraft = !userId
    && (suspendedDraftAvailable || (!manualMode && dirty && snapshot !== null));

  const installSnapshot = useCallback((next: PlannerSnapshot | null) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const installDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);

  const installOnboardingRequired = useCallback((next: boolean) => {
    onboardingRequiredRef.current = next;
    setOnboardingRequired(next);
  }, []);

  useEffect(() => {
    const handleOffline = () => {
      setOffline(true);
      if (activeCloudUserRef.current && dirtyRef.current && !conflictBlockedRef.current) {
        setSaveState('offline');
        setSaveMessage('You are offline. Your changes remain open; reconnect and choose Save changes.');
      }
    };
    const handleOnline = () => {
      setOffline(false);
      setSaveState((current) => current === 'offline' ? 'idle' : current);
      setSaveMessage((current) => current?.startsWith('You are offline.')
        ? 'Back online. Choose Save changes when you are ready.'
        : current);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!auth.ready) return undefined;

    setSyncState('idle');
    const generation = loadGenerationRef.current + loadAttempt + 1;
    loadGenerationRef.current = generation;
    let cancelled = false;
    const nextUserId = userId;

    if (!nextUserId) {
      const previousUserId = activeCloudUserRef.current;
      if (previousUserId && snapshotRef.current && dirtyRef.current) {
        suspendedDraftRef.current = {
          userId: previousUserId,
          snapshot: snapshotRef.current,
          lastSaved: lastSavedRef.current,
          revision: revisionRef.current,
          onboardingRequired: onboardingRequiredRef.current,
        };
        suspendedExportEligibleRef.current = suspendedDraftRef.current;
        backedUpSuspendedDraftRef.current = undefined;
        setSuspendedDraftAvailable(true);
      } else if (previousUserId) {
        suspendedExportEligibleRef.current = undefined;
        setSuspendedDraftAvailable(false);
      }
      activeCloudUserRef.current = undefined;
      setActiveCloudUserId(undefined);
      revisionRef.current = null;
      conflictBlockedRef.current = false;
      setLoading(false);
      setLoadError(undefined);
      if (manualModeRef.current !== 'demo') {
        installSnapshot(null);
        lastSavedRef.current = null;
        installDirty(false);
        installOnboardingRequired(false);
        setSaveState('idle');
        setSaveMessage(undefined);
      }
      return undefined;
    }

    // A later account must never be offered another user's retained draft.
    // Matching-user restoration below remains available while this page lives.
    suspendedExportEligibleRef.current = undefined;
    setSuspendedDraftAvailable(false);
    const previousUserId = activeCloudUserRef.current;
    if (previousUserId && previousUserId !== nextUserId && snapshotRef.current && dirtyRef.current) {
      suspendedDraftRef.current = {
        userId: previousUserId,
        snapshot: snapshotRef.current,
        lastSaved: lastSavedRef.current,
        revision: revisionRef.current,
        onboardingRequired: onboardingRequiredRef.current,
      };
      backedUpSuspendedDraftRef.current = undefined;
    }

    activeCloudUserRef.current = nextUserId;
    setActiveCloudUserId(nextUserId);
    removeDemoSnapshot();
    manualModeRef.current = null;
    setManualMode(null);
    installSnapshot(null);
    lastSavedRef.current = null;
    revisionRef.current = null;
    conflictBlockedRef.current = false;
    installDirty(false);
    setLoading(true);
    setLoadError(undefined);
    setSaveState('idle');
    setSaveMessage(undefined);

    void (async () => {
      try {
        const loaded = await loadPlannerSnapshot(nextUserId);
        if (cancelled || loadGenerationRef.current !== generation || activeCloudUserRef.current !== nextUserId) return;

        const validated = loaded
          ? plannerSnapshotSchema.safeParse(loaded.snapshot)
          : undefined;
        if (validated && !validated.success) {
          throw new Error('Cloud plan failed client validation.');
        }

        const suspended = suspendedDraftRef.current?.userId === nextUserId
          ? suspendedDraftRef.current
          : undefined;
        const loadedRevision = loaded?.revision ?? null;

        if (suspended) {
          suspendedDraftRef.current = undefined;
          backedUpSuspendedDraftRef.current = undefined;
          installSnapshot(suspended.snapshot);
          lastSavedRef.current = validated?.success ? validated.data : suspended.lastSaved;
          revisionRef.current = loadedRevision;
          installOnboardingRequired(suspended.onboardingRequired);
          installDirty(true);
          if (suspended.revision === loadedRevision) {
            setSaveState('idle');
            setSaveMessage('Your unsaved draft was restored. Choose Save changes when you are ready.');
          } else {
            conflictBlockedRef.current = true;
            setSaveState('conflict');
            setSaveMessage('The cloud plan changed while this draft was open. Export the draft if needed, then reload the cloud copy.');
          }
          return;
        }

        if (validated?.success && loaded) {
          installSnapshot(validated.data);
          lastSavedRef.current = validated.data;
          revisionRef.current = loaded.revision;
          installOnboardingRequired(false);
          setSyncState('synced');
        } else {
          const next: PlannerSnapshot = {
            plan: createBlankPlan({ firstName: firstNameRef.current }),
            scenarios: [],
          };
          installSnapshot(next);
          lastSavedRef.current = null;
          revisionRef.current = null;
          installOnboardingRequired(true);
        }
        editSequenceRef.current = 0;
        installDirty(false);
        setSaveState('idle');
      } catch (error) {
        if (cancelled || loadGenerationRef.current !== generation || activeCloudUserRef.current !== nextUserId) return;
        installSnapshot(null);
        lastSavedRef.current = null;
        revisionRef.current = null;
        installDirty(false);
        setLoadError(cloudLoadMessage(error));
        setSaveState(error instanceof CloudRepositoryError && error.code === 'offline' ? 'offline' : 'error');
        setSaveMessage(cloudLoadMessage(error));
      } finally {
        if (!cancelled && loadGenerationRef.current === generation && activeCloudUserRef.current === nextUserId) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      syncRequestRef.current = null;
    };
  }, [
    auth.ready,
    installDirty,
    installOnboardingRequired,
    installSnapshot,
    loadAttempt,
    userId,
  ]);

  const checkForUpdates = useCallback(async () => {
    const planId = snapshotRef.current?.plan.id;
    const revision = revisionRef.current;
    if (!auth.ready || !userId || activeCloudUserRef.current !== userId || !planId || revision === null
      || onboardingRequiredRef.current || document.hidden || !navigator.onLine
      || inFlightSaveRef.current || conflictBlockedRef.current || syncRequestRef.current) return;

    const request = Symbol();
    syncRequestRef.current = request;
    const isCurrent = () => syncRequestRef.current === request && activeCloudUserRef.current === userId
      && revisionRef.current === revision && snapshotRef.current?.plan.id === planId;

    // Recheck after *each* network boundary. An edit, save or sign-out can
    // happen between the small revision lookup and the complete snapshot read.
    function canReplace() {
      if (dirtyRef.current) {
        conflictBlockedRef.current = true;
        setSaveState('conflict');
        setSaveMessage('Your plan was saved elsewhere. Your edits are still open here.');
        setSyncState('idle');
        return false;
      }
      if (document.hidden || !navigator.onLine || hasOpenDraft()) {
        setSyncState('pending');
        return false;
      }
      return true;
    }

    setSyncState('checking');
    try {
      const latest = await loadPlannerRevision(userId, planId);
      if (!isCurrent()) return;
      if (latest === revision) {
        setSyncState('synced');
        return;
      }
      if (latest < revision) {
        setSyncState('error');
        return;
      }
      if (!canReplace()) return;
      const loaded = await loadPlannerSnapshot(userId);
      if (!isCurrent()) return;
      if (!loaded || loaded.revision < latest || loaded.snapshot.plan.id !== planId) {
        setSyncState('error');
        return;
      }
      if (!canReplace()) return;
      // The repository validates the whole snapshot and checks its revision
      // again after reading the child tables. Never merge partial collections.
      revisionRef.current = loaded.revision;
      lastSavedRef.current = loaded.snapshot;
      installSnapshot(loaded.snapshot);
      setSaveState('saved');
      setSaveMessage('Updated with the latest saved plan.');
      setSyncState('synced');
    } catch {
      if (isCurrent()) setSyncState('error');
    } finally {
      if (syncRequestRef.current === request) syncRequestRef.current = null;
    }
  }, [auth.ready, installSnapshot, userId]);

  useEffect(() => {
    if (!userId || !auth.ready) return;
    const check = () => { void checkForUpdates(); };
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    const interval = window.setInterval(check, 60_000);
    return () => {
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(interval);
    };
  }, [auth.ready, checkForUpdates, userId]);

  useEffect(() => {
    if (syncState !== 'pending') return;
    // Wait locally for a panel or draft to close. There is no network polling
    // on this short interval while an editor stays open.
    const interval = window.setInterval(() => {
      if (!document.hidden && !hasOpenDraft()) void checkForUpdates();
    }, 3_000);
    return () => window.clearInterval(interval);
  }, [checkForUpdates, syncState]);

  useEffect(() => {
    const warnIfDirty = (event: BeforeUnloadEvent) => {
      const unbackedSuspended = suspendedDraftRef.current
        && suspendedExportEligibleRef.current === suspendedDraftRef.current
        && backedUpSuspendedDraftRef.current !== suspendedDraftRef.current;
      if (!dirtyRef.current && !unbackedSuspended) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warnIfDirty);
    return () => window.removeEventListener('beforeunload', warnIfDirty);
  }, []);

  const exportSuspendedCloudDraft = useCallback((): boolean => {
    const suspended = suspendedDraftRef.current;
    if (userId || activeCloudUserRef.current || !suspended
      || suspendedExportEligibleRef.current !== suspended) return false;
    try {
      downloadPlanExport(suspended.snapshot, 'accessible-finance-unsaved-plan.json');
      // This marks a download request, not a guaranteed file save. The account
      // panel still asks the reader to confirm the backup before leaving.
      backedUpSuspendedDraftRef.current = suspended;
      return true;
    } catch {
      return false;
    }
  }, [userId]);

  const startDemo = useCallback((preset?: DemoPresetId) => {
    const next = preset ? createDemoSnapshot(preset) : readDemoSnapshot() ?? createDemoSnapshot();
    const stored = writeDemoSnapshot(next);
    lastSavedRef.current = stored ? next : null;
    revisionRef.current = null;
    editSequenceRef.current = 0;
    conflictBlockedRef.current = false;
    installSnapshot(next);
    manualModeRef.current = 'demo';
    setManualMode('demo');
    installOnboardingRequired(false);
    installDirty(false);
    setSaveState(stored ? 'saved' : 'error');
    setSaveMessage(stored ? undefined
      : 'Your browser cannot keep the example after a refresh. Changes last until you leave this page.');
  }, [installDirty, installOnboardingRequired, installSnapshot]);

  const exitDemo = useCallback(() => {
    removeDemoSnapshot();
    lastSavedRef.current = null;
    revisionRef.current = null;
    editSequenceRef.current = 0;
    conflictBlockedRef.current = false;
    installSnapshot(null);
    manualModeRef.current = null;
    setManualMode(null);
    installDirty(false);
    setSaveState('idle');
    setSaveMessage(undefined);
  }, [installDirty, installSnapshot]);

  const markEdited = useCallback(() => {
    editSequenceRef.current += 1;
    installDirty(true);
    if (!conflictBlockedRef.current) {
      setSaveState('idle');
      setSaveMessage(undefined);
    }
  }, [installDirty]);

  const replaceSnapshot = useCallback((next: PlannerSnapshot) => {
    installSnapshot(next);
    markEdited();
  }, [installSnapshot, markEdited]);

  const updatePlan = useCallback((updater: (plan: FinancialPlan) => FinancialPlan) => {
    const current = snapshotRef.current;
    if (!current) return;
    installSnapshot({ ...current, plan: updater(current.plan) });
    markEdited();
  }, [installSnapshot, markEdited]);

  const setScenarios = useCallback((scenarios: PlanScenario[]) => {
    const current = snapshotRef.current;
    if (!current) return;
    installSnapshot({ ...current, scenarios });
    markEdited();
  }, [installSnapshot, markEdited]);

  const save = useCallback((provided?: PlannerSnapshot): Promise<boolean> => {
    if (inFlightSaveRef.current) return inFlightSaveRef.current;
    if (!validateNumberFields()) {
      setSaveState('error');
      setSaveMessage('Correct the highlighted number before saving. That edit has not been applied to your plan.');
      return Promise.resolve(false);
    }

    const next = provided ?? snapshotRef.current;
    const currentMode = userId ? 'cloud' : manualMode;
    const currentUserId = userId;
    if (!next || !currentMode) return Promise.resolve(false);

    if (currentMode === 'cloud' && conflictBlockedRef.current) {
      setSaveState('conflict');
      setSaveMessage('Export this draft if needed, then reload the cloud copy before making another save.');
      return Promise.resolve(false);
    }

    const validated = plannerSnapshotSchema.safeParse(next);
    if (!validated.success) {
      setSaveState('error');
      setSaveMessage(formatValidationError(validated.error));
      return Promise.resolve(false);
    }

    if (currentMode === 'cloud' && (offline || (typeof navigator !== 'undefined' && !navigator.onLine))) {
      setSaveState('offline');
      setSaveMessage('You are offline. Your changes remain open; reconnect and choose Save changes.');
      return Promise.resolve(false);
    }

    const generation = loadGenerationRef.current;
    const editSequence = editSequenceRef.current;
    const expectedRevision = revisionRef.current;
    syncRequestRef.current = null;
    setSyncState('idle');
    setSaveState('saving');
    setSaveMessage(currentMode === 'demo'
      ? 'Saving in this browser session…'
      : 'Saving securely to your cloud plan…');

    const operation = (async (): Promise<boolean> => {
      try {
        let savedRevision = expectedRevision;
        if (currentMode === 'demo') {
          if (!writeDemoSnapshot(validated.data)) {
            setSaveState('error');
            setSaveMessage('Your browser cannot keep the example after a refresh. Your changes are still open on this page.');
            return false;
          }
        } else {
          const saved = await savePlannerSnapshot(validated.data, expectedRevision);
          savedRevision = saved.revision;
        }

        const stillCurrent = loadGenerationRef.current === generation
          && activeCloudUserRef.current === currentUserId
          && (currentMode === 'cloud' ? Boolean(currentUserId) : !activeCloudUserRef.current);
        if (!stillCurrent) return false;

        revisionRef.current = savedRevision;
        lastSavedRef.current = validated.data;
        if (currentMode === 'cloud') setSyncState('synced');
        if (editSequenceRef.current === editSequence) {
          installDirty(false);
          setSaveState('saved');
          setSaveMessage(currentMode === 'demo'
            ? 'Saved for this browser session. Nothing was uploaded.'
            : 'Cloud plan saved.');
        } else {
          installDirty(true);
          setSaveState('idle');
          setSaveMessage('Earlier changes were saved. Newer edits are still waiting to be saved.');
        }
        return true;
      } catch (error) {
        const stillCurrent = loadGenerationRef.current === generation
          && activeCloudUserRef.current === currentUserId;
        if (!stillCurrent) return false;
        const failure = cloudSaveMessage(error);
        if (failure.state === 'conflict') conflictBlockedRef.current = true;
        if (failure.state === 'offline') setOffline(true);
        installDirty(true);
        setSaveState(failure.state);
        setSaveMessage(failure.message);
        return false;
      }
    })();

    inFlightSaveRef.current = operation;
    void operation.finally(() => {
      if (inFlightSaveRef.current === operation) inFlightSaveRef.current = null;
    });
    return operation;
  }, [installDirty, manualMode, offline, userId]);

  const completeOnboarding = useCallback(async (plan: FinancialPlan): Promise<boolean> => {
    const next = { plan, scenarios: [] };
    installSnapshot(next);
    markEdited();
    const saved = await save(next);
    if (saved && !dirtyRef.current) installOnboardingRequired(false);
    return saved;
  }, [installOnboardingRequired, installSnapshot, markEdited, save]);

  const retryCloudLoad = useCallback(() => {
    setLoadError(undefined);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const discardAndReloadCloud = useCallback(() => {
    if (!userId) return;
    suspendedDraftRef.current = undefined;
    suspendedExportEligibleRef.current = undefined;
    backedUpSuspendedDraftRef.current = undefined;
    setSuspendedDraftAvailable(false);
    conflictBlockedRef.current = false;
    revisionRef.current = null;
    lastSavedRef.current = null;
    editSequenceRef.current = 0;
    installSnapshot(null);
    installDirty(false);
    setLoadError(undefined);
    setSaveState('idle');
    setSaveMessage(undefined);
    setLoadAttempt((attempt) => attempt + 1);
  }, [installDirty, installSnapshot, userId]);

  const value = useMemo<PlannerContextValue>(() => ({
    mode,
    syncState,
    checkForUpdates,
    snapshot,
    loading: effectiveLoading,
    loadError,
    onboardingRequired,
    dirty,
    hasSuspendedCloudDraft,
    exportSuspendedCloudDraft,
    offline,
    saveState,
    saveMessage,
    startDemo,
    exitDemo,
    updatePlan,
    replaceSnapshot,
    setScenarios,
    save,
    completeOnboarding,
    retryCloudLoad,
    discardAndReloadCloud,
  }), [
    checkForUpdates,
    completeOnboarding,
    dirty,
    discardAndReloadCloud,
    exitDemo,
    effectiveLoading,
    exportSuspendedCloudDraft,
    hasSuspendedCloudDraft,
    loadError,
    mode,
    offline,
    onboardingRequired,
    replaceSnapshot,
    retryCloudLoad,
    save,
    saveMessage,
    saveState,
    setScenarios,
    snapshot,
    startDemo,
    syncState,
    updatePlan,
  ]);

  return <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>;
}

export function usePlanner(): PlannerContextValue {
  const value = useContext(PlannerContext);
  if (!value) throw new Error('usePlanner must be used inside PlannerProvider.');
  return value;
}

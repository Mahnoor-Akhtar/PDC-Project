import { create } from 'zustand';
import {
  calibrate,
  CalibrationPoint,
  CalibrationRunResult,
} from '../engine/calibrate';
import { SCHEDULERS, SchedulerMetadata } from '../engine/schedulers';
import { sanitizeMsPerUnit } from '../engine/workload';
import type {
  ArenaState,
  BenchmarkState,
  ExecutionSegment,
  MsPerUnitMap,
  RunRecord,
  SchedulerId,
  WorkloadType,
} from '../engine/types';
import { detectSystem, SystemInfo } from '../utils/systemInfo';

export type NavTab =
  | 'home'
  | 'problem'
  | 'architecture'
  | 'simulator'
  | 'arena'
  | 'results';

export type DetectionStatus = 'idle' | 'detecting' | 'ready' | 'error';
export type CalibrationStatus = 'idle' | 'running' | 'done' | 'error';

export interface UserProfile {
  name: string;
  rollNo: string;
  group: string;
}

export interface CalibrationState {
  status: CalibrationStatus;
  results: CalibrationPoint[];
  bestWorkerCount: number | null;
  bestSpeedup: number | null;
  ts: number | null;
  error: string | null;
}

export interface SimulatorSettings {
  taskCount: number;
  taskType: WorkloadType;
  workers: number;
  algorithm: SchedulerId;
}

export interface SimulatorLiveState {
  status: 'idle' | 'running' | 'paused' | 'done' | 'error';
  activeElapsedMs: number;
  pendingCount: number;
  runningCount: number;
  doneCount: number;
  totalCount: number;
  perWorkerBusyMs: number[];
  segments: ExecutionSegment[];
  scaledDownNote: string | null;
  latestSummary: {
    speedup: number | null;
    efficiency: number | null;
    imbalanceRatio: number;
    seqMethod: 'full' | 'extrapolated' | null;
  } | null;
  error: string | null;
}

export interface ProblemScreenState {
  status: 'idle' | 'running' | 'done' | 'error';
  lanes: number;
  beforeBusyMs: number[];
  afterBusyMs: number[];
  beforeMakespanMs: number | null;
  afterMakespanMs: number | null;
  seqMs: number | null;
  beforeImbalance: number | null;
  afterImbalance: number | null;
  speedup: number | null;
  efficiency: number | null;
  overheadShare: number | null;
  error: string | null;
}

interface PersistedWorkspaceV1 {
  runs: RunRecord[];
  benchmark: Partial<BenchmarkState> | null;
  arenaSummary: {
    preset: ArenaState['preset'];
    winnerId: SchedulerId | null;
    checksumsMatch: boolean;
    totalRaceMs: number | null;
    speedupVsFcfs: number | null;
    ts: number | null;
    taskCount: number;
    workersUsed: number;
    algorithms: Array<{
      id: SchedulerId;
      name: string;
      subtitle: string;
      medianMs: number;
      iqrMs: number;
      imbalanceRatio?: number;
      stealCount?: number;
      checksum: number;
      perWorkerBusyMs: number[];
    }>;
    skewCv?: number | null;
    heaviestTaskPct?: number | null;
  } | null;
}

export interface SystemStoreState {
  /** Hardware & browser capability details detected by detectSystem(). */
  systemInfo: SystemInfo | null;
  /** Current status of initial hardware detection. */
  detectionStatus: DetectionStatus;
  /** Maximum recommended parallel workers derived from logicalCores. */
  maxWorkers: number;
  /** Calibrated ms per unit for prime, matrix, sort. */
  msPerUnit: MsPerUnitMap | null;
  /** Multi-core Web Worker calibration benchmark state & results. */
  calibration: CalibrationState;
  /** Student/User profile persisted safely in localStorage. */
  profile: UserProfile;
  /** Central registry of the 5 available scheduling algorithms. */
  schedulers: SchedulerMetadata[];
  /** Current active navigation tab. */
  activeTab: NavTab;
  /** Whether the top-right profile popover/modal is open. */
  profileOpen: boolean;

  /** Problem screen live comparison state */
  problem: ProblemScreenState;
  /** Simulator user controls + live run state (persists across tab switches) */
  simulatorSettings: SimulatorSettings;
  simulatorLive: SimulatorLiveState;
  /** Persisted run history (max 50 summaries in localStorage) */
  runs: RunRecord[];
  /** Arena race results + closest-to-median timelines */
  arena: ArenaState;
  /** Results benchmark state (scaling sweep + algorithm comparison) */
  benchmark: BenchmarkState;

  runSystemDetection: () => SystemInfo | null;
  runCalibration: (signal?: AbortSignal) => Promise<CalibrationRunResult | null>;
  setCalibration: (calibration: CalibrationState) => void;
  setMaxWorkers: (count: number) => void;
  setMsPerUnit: (map: MsPerUnitMap) => void;
  setProfile: (next: Partial<UserProfile>) => void;
  setActiveTab: (tab: NavTab) => void;
  setProfileOpen: (open: boolean) => void;
  setProblemState: (patch: Partial<ProblemScreenState>) => void;
  setSimulatorSettings: (patch: Partial<SimulatorSettings>) => void;
  setSimulatorLive: (patch: Partial<SimulatorLiveState>) => void;
  addRunRecord: (record: RunRecord) => void;
  setArenaState: (patch: Partial<ArenaState>) => void;
  setBenchmarkState: (patch: Partial<BenchmarkState>) => void;
}

const PROFILE_STORAGE_KEY = 'pdslb_user_profile_v1';
const LEGACY_WORKSPACE_KEY = 'pdslb_workspace_v1';
const WORKSPACE_STORAGE_KEY = 'pdslb_workspace_v2';
const WORKSPACE_SCHEMA_VERSION = 3;
const VALID_TABS: NavTab[] = ['home', 'problem', 'architecture', 'simulator', 'arena', 'results'];

function getInitialTabFromUrl(): NavTab {
  try {
    const param = new URLSearchParams(window.location.search).get('tab') as NavTab | null;
    if (param && VALID_TABS.includes(param)) {
      return param;
    }
  } catch {
    // Ignore
  }
  return 'home';
}

function loadProfileFromStorage(): UserProfile {
  const empty: UserProfile = { name: '', rollNo: '', group: '' };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return empty;
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      rollNo: typeof parsed.rollNo === 'string' ? parsed.rollNo : '',
      group: typeof parsed.group === 'string' ? parsed.group : '',
    };
  } catch {
    return empty;
  }
}

function saveProfileToStorage(profile: UserProfile): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore
  }
}

const VALID_ARENA_PRESETS: ReadonlySet<string> = new Set([
  'balanced',
  'mixed',
  'unbalanced',
  'extreme',
]);

const VALID_SCHEDULER_IDS: ReadonlySet<string> = new Set([
  'fcfs',
  'round-robin',
  'sjf',
  'dynamic-queue',
  'work-stealing',
]);

interface PersistedWorkspaceV2 extends PersistedWorkspaceV1 {
  version: typeof WORKSPACE_SCHEMA_VERSION;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeArenaSummary(raw: unknown): PersistedWorkspaceV1['arenaSummary'] {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!VALID_ARENA_PRESETS.has(String(obj.preset))) return null;
  if (!Array.isArray(obj.algorithms) || obj.algorithms.length === 0) return null;

  const validAlgos = obj.algorithms.filter((item): item is NonNullable<PersistedWorkspaceV1['arenaSummary']>['algorithms'][number] => {
    if (!item || typeof item !== 'object') return false;
    const a = item as Record<string, unknown>;
    return (
      VALID_SCHEDULER_IDS.has(String(a.id)) &&
      typeof a.name === 'string' &&
      typeof a.subtitle === 'string' &&
      isFiniteNum(a.medianMs) &&
      isFiniteNum(a.iqrMs) &&
      isFiniteNum(a.checksum) &&
      Array.isArray(a.perWorkerBusyMs)
    );
  });

  if (validAlgos.length !== obj.algorithms.length) return null;

  return {
    preset: obj.preset as ArenaState['preset'],
    winnerId: VALID_SCHEDULER_IDS.has(String(obj.winnerId))
      ? (obj.winnerId as SchedulerId)
      : null,
    checksumsMatch: Boolean(obj.checksumsMatch),
    totalRaceMs: isFiniteNum(obj.totalRaceMs) ? obj.totalRaceMs : null,
    speedupVsFcfs: isFiniteNum(obj.speedupVsFcfs) ? obj.speedupVsFcfs : null,
    skewCv: isFiniteNum(obj.skewCv) ? obj.skewCv : null,
    heaviestTaskPct: isFiniteNum(obj.heaviestTaskPct) ? obj.heaviestTaskPct : null,
    ts: isFiniteNum(obj.ts) ? obj.ts : null,
    taskCount: isFiniteNum(obj.taskCount) ? obj.taskCount : 1000,
    workersUsed: isFiniteNum(obj.workersUsed) ? obj.workersUsed : 4,
    algorithms: validAlgos.map((a) => ({
      ...a,
      imbalanceRatio: isFiniteNum(a.imbalanceRatio) ? a.imbalanceRatio : 1,
      stealCount: isFiniteNum(a.stealCount) ? a.stealCount : 0,
    })),
  };
}

function sanitizeBenchmark(raw: unknown): PersistedWorkspaceV1['benchmark'] {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const history = Array.isArray(obj.history)
    ? obj.history.filter(
        (h): h is BenchmarkState['history'][number] =>
          Boolean(h && typeof h === 'object') &&
          isFiniteNum((h as Record<string, unknown>).ts) &&
          isFiniteNum((h as Record<string, unknown>).speedup) &&
          isFiniteNum((h as Record<string, unknown>).efficiency) &&
          isFiniteNum((h as Record<string, unknown>).timeMs)
      )
    : [];

  if (obj.status !== 'done' || !Array.isArray(obj.scaling) || !Array.isArray(obj.algorithms)) {
    return history.length > 0 ? { history } : null;
  }

  return {
    status: 'done',
    progressLabel: '',
    scaling: obj.scaling as BenchmarkState['scaling'],
    algorithms: obj.algorithms as BenchmarkState['algorithms'],
    seqMs: isFiniteNum(obj.seqMs) ? obj.seqMs : null,
    bestAlgorithmId: VALID_SCHEDULER_IDS.has(String(obj.bestAlgorithmId))
      ? (obj.bestAlgorithmId as SchedulerId)
      : null,
    bestAlgorithmName: typeof obj.bestAlgorithmName === 'string' ? obj.bestAlgorithmName : null,
    bestSpeedup: isFiniteNum(obj.bestSpeedup) ? obj.bestSpeedup : null,
    bestEfficiency: isFiniteNum(obj.bestEfficiency) ? obj.bestEfficiency : null,
    bestTimeMs: isFiniteNum(obj.bestTimeMs) ? obj.bestTimeMs : null,
    karpFlattSerialFraction: isFiniteNum(obj.karpFlattSerialFraction)
      ? obj.karpFlattSerialFraction
      : null,
    estimatedParallelFraction: isFiniteNum(obj.estimatedParallelFraction)
      ? obj.estimatedParallelFraction
      : null,
    workersUsed: isFiniteNum(obj.workersUsed) ? obj.workersUsed : 4,
    taskCount: isFiniteNum(obj.taskCount) ? obj.taskCount : 400,
    reps: isFiniteNum(obj.reps) ? obj.reps : 3,
    history,
    ts: isFiniteNum(obj.ts) ? obj.ts : null,
    error: null,
  };
}

function loadWorkspaceFromStorage(): Partial<PersistedWorkspaceV1> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    // Always migrate/clear legacy v1 workspace key if present with incompatible shape
    if (window.localStorage.getItem(LEGACY_WORKSPACE_KEY) !== null) {
      window.localStorage.removeItem(LEGACY_WORKSPACE_KEY);
    }

    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceV2>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== WORKSPACE_SCHEMA_VERSION) {
      console.warn('[PDSLB] Clearing incompatible cached workspace schema.');
      window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      return {};
    }

    const runs = Array.isArray(parsed.runs)
      ? parsed.runs.filter(
          (r): r is RunRecord =>
            Boolean(r && typeof r === 'object') &&
            typeof (r as RunRecord).id === 'string' &&
            typeof (r as RunRecord).algorithmName === 'string' &&
            isFiniteNum((r as RunRecord).makespanMs)
        )
      : [];

    return {
      runs,
      benchmark: sanitizeBenchmark(parsed.benchmark),
      arenaSummary: sanitizeArenaSummary(parsed.arenaSummary),
    };
  } catch {
    try {
      window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_WORKSPACE_KEY);
    } catch {
      // Ignore
    }
    return {};
  }
}

function saveWorkspaceToStorage(state: SystemStoreState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: PersistedWorkspaceV2 = {
      version: WORKSPACE_SCHEMA_VERSION,
      runs: state.runs.slice(0, 50),
      benchmark:
        state.benchmark.status === 'done'
          ? {
              status: 'done',
              progressLabel: '',
              scaling: state.benchmark.scaling,
              algorithms: state.benchmark.algorithms,
              seqMs: state.benchmark.seqMs,
              bestAlgorithmId: state.benchmark.bestAlgorithmId,
              bestAlgorithmName: state.benchmark.bestAlgorithmName,
              bestSpeedup: state.benchmark.bestSpeedup,
              bestEfficiency: state.benchmark.bestEfficiency,
              bestTimeMs: state.benchmark.bestTimeMs,
              karpFlattSerialFraction: state.benchmark.karpFlattSerialFraction,
              estimatedParallelFraction: state.benchmark.estimatedParallelFraction,
              workersUsed: state.benchmark.workersUsed,
              taskCount: state.benchmark.taskCount,
              reps: state.benchmark.reps,
              history: state.benchmark.history.slice(-12),
              ts: state.benchmark.ts,
              error: null,
            }
          : state.benchmark.history.length > 0
            ? { history: state.benchmark.history.slice(-12) }
            : null,
      arenaSummary:
        state.arena.status === 'done'
          ? {
              preset: state.arena.preset,
              winnerId: state.arena.winnerId,
              checksumsMatch: state.arena.checksumsMatch,
              totalRaceMs: state.arena.totalRaceMs,
              speedupVsFcfs: state.arena.speedupVsFcfs,
              skewCv: state.arena.skewCv,
              heaviestTaskPct: state.arena.heaviestTaskPct,
              ts: state.arena.ts,
              taskCount: state.arena.taskCount,
              workersUsed: state.arena.workersUsed,
              algorithms: state.arena.algorithms.map((a) => ({
                id: a.id,
                name: a.name,
                subtitle: a.subtitle,
                medianMs: a.medianMs,
                iqrMs: a.iqrMs,
                imbalanceRatio: a.imbalanceRatio,
                stealCount: a.stealCount,
                checksum: a.checksum,
                perWorkerBusyMs: a.perWorkerBusyMs,
              })),
            }
          : null,
    };
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

const persisted = loadWorkspaceFromStorage();

const initialBenchmark: BenchmarkState = {
  status: persisted.benchmark?.status === 'done' ? 'done' : 'idle',
  progressLabel: '',
  scaling: persisted.benchmark?.scaling ?? [],
  algorithms: persisted.benchmark?.algorithms ?? [],
  seqMs: persisted.benchmark?.seqMs ?? null,
  bestAlgorithmId: persisted.benchmark?.bestAlgorithmId ?? null,
  bestAlgorithmName: persisted.benchmark?.bestAlgorithmName ?? null,
  bestSpeedup: persisted.benchmark?.bestSpeedup ?? null,
  bestEfficiency: persisted.benchmark?.bestEfficiency ?? null,
  bestTimeMs: persisted.benchmark?.bestTimeMs ?? null,
  karpFlattSerialFraction: persisted.benchmark?.karpFlattSerialFraction ?? null,
  estimatedParallelFraction: persisted.benchmark?.estimatedParallelFraction ?? null,
  workersUsed: persisted.benchmark?.workersUsed ?? 4,
  taskCount: persisted.benchmark?.taskCount ?? 400,
  reps: persisted.benchmark?.reps ?? 3,
  history: persisted.benchmark?.history ?? [],
  ts: persisted.benchmark?.ts ?? null,
  error: null,
};

const initialArena: ArenaState = persisted.arenaSummary
  ? {
      status: 'done',
      preset: persisted.arenaSummary.preset,
      progressLabel: '',
      taskCount: persisted.arenaSummary.taskCount,
      workersUsed: persisted.arenaSummary.workersUsed,
      algorithms: persisted.arenaSummary.algorithms.map((a) => ({
        ...a,
        imbalanceRatio: a.imbalanceRatio ?? 1,
        stealCount: a.stealCount ?? 0,
        replaySegments: [],
      })),
      winnerId: persisted.arenaSummary.winnerId,
      checksumsMatch: persisted.arenaSummary.checksumsMatch,
      totalRaceMs: persisted.arenaSummary.totalRaceMs,
      speedupVsFcfs: persisted.arenaSummary.speedupVsFcfs,
      skewCv: persisted.arenaSummary.skewCv ?? null,
      heaviestTaskPct: persisted.arenaSummary.heaviestTaskPct ?? null,
      fromCache: true,
      cache: {
        [persisted.arenaSummary.preset]: {
          preset: persisted.arenaSummary.preset,
          taskCount: persisted.arenaSummary.taskCount,
          workersUsed: persisted.arenaSummary.workersUsed,
          algorithms: persisted.arenaSummary.algorithms.map((a) => ({
            ...a,
            imbalanceRatio: a.imbalanceRatio ?? 1,
            stealCount: a.stealCount ?? 0,
            replaySegments: [],
          })),
          winnerId: persisted.arenaSummary.winnerId,
          checksumsMatch: persisted.arenaSummary.checksumsMatch,
          totalRaceMs: persisted.arenaSummary.totalRaceMs,
          speedupVsFcfs: persisted.arenaSummary.speedupVsFcfs,
          skewCv: persisted.arenaSummary.skewCv ?? null,
          heaviestTaskPct: persisted.arenaSummary.heaviestTaskPct ?? null,
          ts: persisted.arenaSummary.ts,
        },
      },
      ts: persisted.arenaSummary.ts,
      error: null,
    }
  : {
      status: 'idle',
      preset: 'unbalanced',
      progressLabel: '',
      taskCount: 1000,
      workersUsed: 4,
      algorithms: [],
      winnerId: null,
      checksumsMatch: true,
      totalRaceMs: null,
      speedupVsFcfs: null,
      skewCv: null,
      heaviestTaskPct: null,
      fromCache: false,
      cache: {},
      ts: null,
      error: null,
    };

export const useSystemStore = create<SystemStoreState>((set, get) => ({
  systemInfo: null,
  detectionStatus: 'idle',
  maxWorkers: 4,
  msPerUnit: null,
  calibration: {
    status: 'idle',
    results: [],
    bestWorkerCount: null,
    bestSpeedup: null,
    ts: null,
    error: null,
  },
  profile: loadProfileFromStorage(),
  schedulers: SCHEDULERS,
  activeTab: getInitialTabFromUrl(),
  profileOpen: false,

  problem: {
    status: 'idle',
    lanes: 4,
    beforeBusyMs: [],
    afterBusyMs: [],
    beforeMakespanMs: null,
    afterMakespanMs: null,
    seqMs: null,
    beforeImbalance: null,
    afterImbalance: null,
    speedup: null,
    efficiency: null,
    overheadShare: null,
    error: null,
  },

  simulatorSettings: {
    taskCount: 100,
    taskType: 'mixed',
    workers: 4,
    algorithm: 'work-stealing',
  },

  simulatorLive: {
    status: 'idle',
    activeElapsedMs: 0,
    pendingCount: 0,
    runningCount: 0,
    doneCount: 0,
    totalCount: 0,
    perWorkerBusyMs: [],
    segments: [],
    scaledDownNote: null,
    latestSummary: null,
    error: null,
  },

  runs: Array.isArray(persisted.runs) ? persisted.runs : [],
  arena: initialArena,
  benchmark: initialBenchmark,

  runSystemDetection: () => {
    set({ detectionStatus: 'detecting' });
    try {
      const info = detectSystem();
      const clampedWorkers = Math.max(1, info.logicalCores);
      set((s) => ({
        systemInfo: info,
        maxWorkers: clampedWorkers,
        detectionStatus: 'ready',
        simulatorSettings: {
          ...s.simulatorSettings,
          workers: Math.min(clampedWorkers, Math.max(1, clampedWorkers)),
        },
        problem: {
          ...s.problem,
          lanes: Math.min(4, clampedWorkers),
        },
      }));
      return info;
    } catch {
      set({ detectionStatus: 'error' });
      return null;
    }
  },

  runCalibration: async (signal?: AbortSignal) => {
    const currentInfo = get().systemInfo;
    const targetWorkers = currentInfo?.logicalCores ?? get().maxWorkers;

    if (currentInfo && !currentInfo.workersSupported) {
      set({
        calibration: {
          status: 'error',
          results: [],
          bestWorkerCount: null,
          bestSpeedup: null,
          ts: Date.now(),
          error: 'Web Workers are unsupported in this browser.',
        },
      });
      return null;
    }

    set((state) => ({
      calibration: {
        ...state.calibration,
        status: 'running',
        error: null,
      },
    }));

    try {
      const run = await calibrate(targetWorkers, signal);
      if (signal?.aborted) return null;

      set({
        maxWorkers: targetWorkers,
        calibration: {
          status: 'done',
          results: run.results,
          bestWorkerCount: run.bestWorkerCount,
          bestSpeedup: run.bestSpeedup,
          ts: run.ts,
          error: null,
        },
      });
      return run;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      set({
        calibration: {
          status: 'error',
          results: [],
          bestWorkerCount: null,
          bestSpeedup: null,
          ts: Date.now(),
          error: err instanceof Error ? err.message : 'Calibration failed',
        },
      });
      return null;
    }
  },

  setCalibration: (calibration) => set({ calibration }),

  setMaxWorkers: (count) => {
    const valid = typeof count === 'number' && Number.isFinite(count) ? count : 4;
    const safe = Math.max(1, Math.min(32, Math.floor(valid)));
    set({ maxWorkers: safe });
  },

  setMsPerUnit: (msPerUnit) => set({ msPerUnit: sanitizeMsPerUnit(msPerUnit) }),

  setProfile: (next) => {
    const updated = { ...get().profile, ...next };
    saveProfileToStorage(updated);
    set({ profile: updated });
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab });
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore
    }
  },

  setProfileOpen: (open) => set({ profileOpen: open }),

  setProblemState: (patch) =>
    set((state) => ({ problem: { ...state.problem, ...patch } })),

  setSimulatorSettings: (patch) =>
    set((state) => ({
      simulatorSettings: { ...state.simulatorSettings, ...patch },
    })),

  setSimulatorLive: (patch) =>
    set((state) => ({
      simulatorLive: { ...state.simulatorLive, ...patch },
    })),

  addRunRecord: (record) => {
    set((state) => ({
      runs: [record, ...state.runs].slice(0, 50),
    }));
    saveWorkspaceToStorage(get());
  },

  setArenaState: (patch) => {
    set((state) => ({ arena: { ...state.arena, ...patch } }));
    if (patch.status === 'done') {
      saveWorkspaceToStorage(get());
    }
  },

  setBenchmarkState: (patch) => {
    set((state) => ({ benchmark: { ...state.benchmark, ...patch } }));
    if (patch.status === 'done') {
      saveWorkspaceToStorage(get());
    }
  },
}));

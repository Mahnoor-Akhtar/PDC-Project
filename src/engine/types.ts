/**
 * Core TypeScript types shared across all Web Workers, schedulers, Simulator,
 * Problem, Architecture, Arena, Results, and the Zustand store.
 */

export type TaskKind = 'prime' | 'matrix' | 'sort';

export type WorkloadType =
  | 'balanced'
  | 'light'
  | 'heavy'
  | 'mixed'
  | 'unbalanced'
  | 'extreme';

export type SchedulerId =
  | 'fcfs'
  | 'round-robin'
  | 'sjf'
  | 'dynamic-queue'
  | 'work-stealing';

export type InternalStrategyId = SchedulerId | 'static-skewed' | 'sequential';

/**
 * A divisible computational task. Each task consists of deterministic compute units
 * so Round Robin can preempt on unit boundaries and sequential baselines can extrapolate cleanly.
 */
export interface Task {
  id: number;
  kind: TaskKind;
  units: number;
  arrivalIndex: number;
  seed: number;
  /** Optional display/category weight for Problem screen skew generation */
  weight?: number;
}

/**
 * Slice of a task dispatched in a single batch message to a Web Worker.
 */
export interface WorkItem {
  taskId: number;
  kind: TaskKind;
  fromUnit: number;
  toUnit: number;
  seed: number;
  sliceIndex: number;
  stolen: boolean;
}

/**
 * Typed request sent from main thread to task.worker.ts.
 */
export type WorkerRequest =
  | { type: 'warmup' }
  | {
      type: 'run';
      workerId: number;
      items: WorkItem[];
    };

/**
 * Per-item timing and verification checksum returned by task.worker.ts.
 */
export interface WorkerItemResult {
  taskId: number;
  workerId: number;
  kind: TaskKind;
  fromUnit: number;
  toUnit: number;
  sliceIndex: number;
  stolen: boolean;
  startAbsMs: number;
  endAbsMs: number;
  checksum: number;
}

/**
 * Typed response posted back from task.worker.ts (one message per batch).
 */
export type WorkerResponse =
  | { type: 'warmup_done' }
  | {
      type: 'batch_done';
      workerId: number;
      results: WorkerItemResult[];
    };

/**
 * Recorded execution segment relative to run start t0 (paused time excluded).
 */
export interface ExecutionSegment {
  taskId: number;
  workerId: number;
  kind: TaskKind;
  fromUnit: number;
  toUnit: number;
  totalTaskUnits: number;
  sliceIndex: number;
  stolen: boolean;
  dispatchMs: number;
  startMs: number;
  endMs: number;
  receiveMs: number;
  durationMs: number;
  checksum: number;
}

export interface RunResult {
  strategyId: InternalStrategyId;
  workers: number;
  tasks: Task[];
  segments: ExecutionSegment[];
  makespanMs: number;
  perWorkerBusyMs: number[];
  perWorkerTasksCompleted: number[];
  schedulerDecisionMs: number;
  messageCount: number;
  stealCount: number;
  stolenTaskCount: number;
  avgDispatchLatencyMs: number;
  avgReturnLatencyMs: number;
  checksum: number;
}

export interface SequentialBaseline {
  workloadKey: string;
  ms: number;
  method: 'full' | 'extrapolated';
  sampleUnits: number;
  totalUnits: number;
  checksum: number;
}

export interface MsPerUnitMap {
  prime: number;
  matrix: number;
  sort: number;
}

export interface RunRecord {
  id: string;
  source: 'simulator' | 'arena' | 'benchmark' | 'problem';
  algorithm: InternalStrategyId;
  algorithmName: string;
  workers: number;
  taskCount: number;
  workloadType: string;
  makespanMs: number;
  seqMs: number | null;
  seqMethod: 'full' | 'extrapolated' | null;
  speedup: number | null;
  efficiency: number | null;
  utilization: number;
  perWorkerBusyMs: number[];
  imbalanceRatio: number;
  overheadShare: number;
  steals: number;
  messages: number;
  schedulerDecisionMs: number;
  avgDispatchLatencyMs: number;
  checksum: number;
  ts: number;
}

export interface ScalingPoint {
  workers: number;
  medianMs: number;
  iqrMs: number;
  speedup: number;
  efficiency: number;
  overheadShare?: number;
}

export interface AlgorithmBenchmarkPoint {
  id: SchedulerId;
  name: string;
  medianMs: number;
  iqrMs: number;
  speedup: number;
  efficiency: number;
  checksum: number;
  usefulComputePct?: number;
  idleImbalancePct?: number;
  messagingSchedulingPct?: number;
  avgDispatchLatencyMs?: number;
  avgReturnLatencyMs?: number;
  schedulerDecisionMs?: number;
}

export interface BenchmarkState {
  status: 'idle' | 'running' | 'done' | 'error';
  progressLabel: string;
  scaling: ScalingPoint[];
  algorithms: AlgorithmBenchmarkPoint[];
  seqMs: number | null;
  bestAlgorithmId: SchedulerId | null;
  bestAlgorithmName: string | null;
  bestSpeedup: number | null;
  bestEfficiency: number | null;
  bestTimeMs: number | null;
  karpFlattSerialFraction: number | null;
  estimatedParallelFraction: number | null;
  workersUsed: number;
  taskCount: number;
  reps: number;
  history: Array<{ ts: number; speedup: number; efficiency: number; timeMs: number }>;
  ts: number | null;
  error: string | null;
}

export interface ArenaAlgorithmResult {
  id: SchedulerId;
  name: string;
  subtitle: string;
  medianMs: number;
  iqrMs: number;
  imbalanceRatio: number;
  stealCount: number;
  checksum: number;
  perWorkerBusyMs: number[];
  /** Segments from the repetition closest to median makespan, used for replay */
  replaySegments: ExecutionSegment[];
}

export type ArenaPreset = 'balanced' | 'mixed' | 'unbalanced' | 'extreme';

export interface ArenaPresetCacheEntry {
  preset: ArenaPreset;
  taskCount: number;
  workersUsed: number;
  algorithms: ArenaAlgorithmResult[];
  winnerId: SchedulerId | null;
  checksumsMatch: boolean;
  totalRaceMs: number | null;
  speedupVsFcfs: number | null;
  skewCv: number | null;
  heaviestTaskPct: number | null;
  ts: number | null;
}

export interface ArenaState {
  status: 'idle' | 'measuring' | 'replaying' | 'done' | 'cancelled' | 'error';
  preset: ArenaPreset;
  progressLabel: string;
  taskCount: number;
  workersUsed: number;
  algorithms: ArenaAlgorithmResult[];
  winnerId: SchedulerId | null;
  checksumsMatch: boolean;
  totalRaceMs: number | null;
  speedupVsFcfs: number | null;
  skewCv: number | null;
  heaviestTaskPct: number | null;
  fromCache: boolean;
  cache: Partial<Record<ArenaPreset, ArenaPresetCacheEntry>>;
  ts: number | null;
  error: string | null;
}

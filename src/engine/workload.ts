/**
 * Deterministic seeded workload generator + per-unit cost calibrator.
 * Generates divisible tasks ('prime' | 'matrix' | 'sort') whose unit counts depend only
 * on workload type and calibrated CPU speed—never on worker count.
 */

import type {
  MsPerUnitMap,
  Task,
  TaskKind,
  WorkerRequest,
  WorkerResponse,
  WorkloadType,
} from './types';

const DEFAULT_MS_PER_UNIT: MsPerUnitMap = {
  prime: 0.14,
  matrix: 0.14,
  sort: 0.14,
};

const MAX_SINGLE_WORKER_MS = 120_000;

export function sanitizeMsPerUnit(msPerUnit?: Partial<MsPerUnitMap> | null): MsPerUnitMap {
  const valid = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
  return {
    prime: valid(msPerUnit?.prime, DEFAULT_MS_PER_UNIT.prime),
    matrix: valid(msPerUnit?.matrix, DEFAULT_MS_PER_UNIT.matrix),
    sort: valid(msPerUnit?.sort, DEFAULT_MS_PER_UNIT.sort),
  };
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Calibrates msPerUnit for prime, matrix, and sort on one uncontended warm Web Worker.
 * Runs quickly (~120ms total) so Simulator/Arena/Results can size workloads accurately.
 */
export function calibrateUnitCosts(signal?: AbortSignal): Promise<MsPerUnitMap> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve({ ...DEFAULT_MS_PER_UNIT });
  }

  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ ...DEFAULT_MS_PER_UNIT });
      return;
    }

    let worker: Worker | null = null;
    let settled = false;
    let timeoutId: number | null = null;

    const finish = (map: MsPerUnitMap) => {
      if (settled) return;
      settled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      signal?.removeEventListener('abort', onAbort);
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Ignore
        }
        worker = null;
      }
      resolve(sanitizeMsPerUnit(map));
    };

    timeoutId = window.setTimeout(() => finish({ ...DEFAULT_MS_PER_UNIT }), 8000);

    const onAbort = () => finish({ ...DEFAULT_MS_PER_UNIT });
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      worker = new Worker(new URL('./task.worker.ts', import.meta.url), {
        type: 'module',
      });

      const sampleUnits = 160;
      let warmed = false;

      worker.onmessage = (evt: MessageEvent<WorkerResponse>) => {
        const msg = evt.data;
        if (msg.type === 'warmup_done' && !warmed) {
          warmed = true;
          const req: WorkerRequest = {
            type: 'run',
            workerId: 0,
            items: [
              { taskId: 1, kind: 'prime', fromUnit: 0, toUnit: sampleUnits, seed: 11, sliceIndex: 0, stolen: false },
              { taskId: 2, kind: 'matrix', fromUnit: 0, toUnit: sampleUnits, seed: 22, sliceIndex: 0, stolen: false },
              { taskId: 3, kind: 'sort', fromUnit: 0, toUnit: sampleUnits, seed: 33, sliceIndex: 0, stolen: false },
            ],
          };
          worker?.postMessage(req);
          return;
        }

        if (msg.type === 'batch_done') {
          const map: MsPerUnitMap = { ...DEFAULT_MS_PER_UNIT };
          for (const res of msg.results) {
            const elapsed = Math.max(0.5, res.endAbsMs - res.startAbsMs);
            map[res.kind] = Number(Math.max(0.02, elapsed / sampleUnits).toFixed(4));
          }
          finish(map);
        }
      };

      worker.onerror = () => finish({ ...DEFAULT_MS_PER_UNIT });
      const warmupReq: WorkerRequest = { type: 'warmup' };
      worker.postMessage(warmupReq);
    } catch {
      finish({ ...DEFAULT_MS_PER_UNIT });
    }
  });
}

export interface GenerateWorkloadOptions {
  count: number;
  type: WorkloadType;
  seed: number;
  msPerUnit?: MsPerUnitMap;
  /** Target total single-thread compute ms (e.g. ~20_000 for 6-10s on multi-core, ~4_000 for Arena, ~2_000 for Benchmark) */
  targetSingleThreadMs?: number;
}

export interface GeneratedWorkload {
  workloadKey: string;
  tasks: Task[];
  totalUnits: number;
  estimatedSeqMs: number;
  scaledDown: boolean;
  /** Coefficient of variation (stdDev / mean) of task units */
  skewCv: number;
  /** Percentage of total compute units held by the single heaviest task */
  heaviestTaskPct: number;
}

/**
 * Computes coefficient of variation (CV = stdDev / mean) and heaviest-task share (%).
 */
export function computeWorkloadSkewStats(tasks: Task[]): {
  skewCv: number;
  heaviestTaskPct: number;
} {
  if (tasks.length === 0) return { skewCv: 0, heaviestTaskPct: 0 };
  let sum = 0;
  let maxUnits = 0;
  for (const t of tasks) {
    sum += t.units;
    if (t.units > maxUnits) maxUnits = t.units;
  }
  const mean = sum / tasks.length;
  if (mean <= 0 || sum <= 0) return { skewCv: 0, heaviestTaskPct: 0 };

  let sqDiff = 0;
  for (const t of tasks) {
    const d = t.units - mean;
    sqDiff += d * d;
  }
  const stdDev = Math.sqrt(sqDiff / tasks.length);
  return {
    skewCv: stdDev / mean,
    heaviestTaskPct: (maxUnits / sum) * 100,
  };
}

/**
 * Generates a deterministic divisible task workload.
 * - balanced: uniform equal-size tasks (very low variation)
 * - light: small uniform tasks
 * - heavy: large uniform tasks
 * - mixed: ~70% light, ~30% heavy shuffled deterministically
 * - unbalanced: ~10% tasks ~10x heavier clustered at the FRONT of arrival order
 * - extreme: ~1-2% giant tasks (~30-50x heavier) plus many tiny ones, giants first
 */
export function generateWorkload({
  count,
  type,
  seed,
  msPerUnit = DEFAULT_MS_PER_UNIT,
  targetSingleThreadMs,
}: GenerateWorkloadOptions): GeneratedWorkload {
  const safeCount = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  const safeMs = sanitizeMsPerUnit(msPerUnit);
  const rng = createSeededRng(seed);
  const kinds: TaskKind[] = ['prime', 'matrix', 'sort'];
  const avgMsPerUnit = (safeMs.prime + safeMs.matrix + safeMs.sort) / 3 || 0.14;

  // Base unit ranges per workload type (independent of worker count)
  const rawUnits: number[] = [];
  const rawKinds: TaskKind[] = [];

  for (let i = 0; i < safeCount; i++) {
    const kind = kinds[Math.floor(rng() * kinds.length)];
    rawKinds.push(kind);

    if (type === 'balanced') {
      rawUnits.push(18 + Math.floor(rng() * 3)); // 18..20 (very low CV < 0.05)
    } else if (type === 'light') {
      rawUnits.push(14 + Math.floor(rng() * 10)); // 14..23
    } else if (type === 'heavy') {
      rawUnits.push(72 + Math.floor(rng() * 28)); // 72..99
    } else if (type === 'mixed') {
      const isHeavy = rng() < 0.3;
      rawUnits.push(isHeavy ? 64 + Math.floor(rng() * 28) : 12 + Math.floor(rng() * 10));
    } else if (type === 'unbalanced') {
      const frontHeavyCount = Math.max(1, Math.round(safeCount * 0.1));
      if (i < frontHeavyCount) {
        rawUnits.push(115 + Math.floor(rng() * 30)); // ~10x heavier at front
      } else {
        rawUnits.push(11 + Math.floor(rng() * 5));
      }
    } else {
      // extreme skew: ~1.5% giant tasks (30-50x tiny) placed first
      const giantCount = Math.max(1, Math.round(safeCount * 0.015));
      if (i < giantCount) {
        rawUnits.push(300 + Math.floor(rng() * 140)); // 300..439 vs 8..10 -> ~33-49x
      } else {
        rawUnits.push(8 + Math.floor(rng() * 3)); // 8..10 tiny tasks
      }
    }
  }

  let currentEstimatedMs = rawUnits.reduce(
    (sum, u, idx) => sum + u * safeMs[rawKinds[idx]],
    0
  );

  let scale = 1;
  let scaledDown = false;

  if (targetSingleThreadMs && currentEstimatedMs > 0) {
    scale = targetSingleThreadMs / currentEstimatedMs;
    currentEstimatedMs *= scale;
  }

  if (currentEstimatedMs > MAX_SINGLE_WORKER_MS) {
    const capScale = MAX_SINGLE_WORKER_MS / currentEstimatedMs;
    scale *= capScale;
    currentEstimatedMs = MAX_SINGLE_WORKER_MS;
    scaledDown = true;
  }

  // Clamp scale softly so light tasks always keep >= 1 unit
  const tasks: Task[] = rawUnits.map((u, i) => {
    const units = Math.max(1, Math.round(u * scale));
    return {
      id: i + 1,
      kind: rawKinds[i],
      units,
      arrivalIndex: i,
      seed: (seed * 7919 + i * 104729) >>> 0,
    };
  });

  const totalUnits = tasks.reduce((sum, t) => sum + t.units, 0);
  const estimatedSeqMs = Math.round(totalUnits * avgMsPerUnit);
  const { skewCv, heaviestTaskPct } = computeWorkloadSkewStats(tasks);

  return {
    workloadKey: `${type}-${safeCount}-${seed}-${totalUnits}`,
    tasks,
    totalUnits,
    estimatedSeqMs,
    scaledDown,
    skewCv,
    heaviestTaskPct,
  };
}

/**
 * Generates a 4-lane x 10-slot (max 40 tasks) deterministic skewed workload for ProblemView.
 * Contains a few HEAVY tasks (~4-5x weight) and many LIGHT tasks totaling ~1.2s single-thread CPU.
 */
export function generateSkewedProblemWorkload(
  slotsPerLane: number,
  laneCount: number,
  msPerUnit: MsPerUnitMap = DEFAULT_MS_PER_UNIT
): Task[] {
  const safeSlots = Math.max(1, Math.floor(Number.isFinite(slotsPerLane) ? slotsPerLane : 10));
  const safeLanes = Math.max(1, Math.floor(Number.isFinite(laneCount) ? laneCount : 4));
  const safeMs = sanitizeMsPerUnit(msPerUnit);
  const totalTasks = Math.max(4, Math.min(40, safeSlots * safeLanes));
  const avgUnitMs = (safeMs.prime + safeMs.matrix + safeMs.sort) / 3 || 0.14;
  const targetTotalUnits = Math.max(totalTasks * 4, Math.round(1250 / avgUnitMs));

  const heavyCount = Math.max(3, Math.round(totalTasks * 0.2));
  const lightCount = totalTasks - heavyCount;

  // Give heavy tasks ~5x the weight of light tasks
  const denom = heavyCount * 5 + lightCount;
  const lightUnits = Math.max(2, Math.round(targetTotalUnits / denom));
  const heavyUnits = Math.max(lightUnits * 4, Math.round(lightUnits * 5));

  const kinds: TaskKind[] = ['prime', 'matrix', 'sort'];
  const rng = createSeededRng(42402);
  const tasks: Task[] = [];

  for (let i = 0; i < totalTasks; i++) {
    const isHeavy = i < heavyCount;
    const baseUnits = isHeavy ? heavyUnits : lightUnits;
    const jitter = Math.floor(rng() * (isHeavy ? 6 : 2));
    tasks.push({
      id: i + 1,
      kind: kinds[i % kinds.length],
      units: Math.max(1, baseUnits + jitter),
      arrivalIndex: i,
      seed: (9001 + i * 31337) >>> 0,
      weight: isHeavy ? 5 : 1,
    });
  }

  return tasks;
}

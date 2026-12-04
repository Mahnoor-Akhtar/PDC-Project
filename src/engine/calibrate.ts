import type {
  CalibrationWorkerRequest,
  CalibrationWorkerResponse,
} from './calibration.worker';

/**
 * Calibration benchmark point for a specific worker thread count.
 */
export interface CalibrationPoint {
  workers: number;
  timeMs: number;
  speedup: number;
  efficiency: number;
}

export interface CalibrationRunResult {
  results: CalibrationPoint[];
  bestWorkerCount: number;
  bestSpeedup: number;
  ts: number;
}

// Fixed CPU-bound prime counting limit (~60-120ms for 1 worker on typical CPUs, ~1.5s total calibration)
const BENCHMARK_UPPER_LIMIT = 360_000;
const WARMUP_UPPER_LIMIT = 80_000;
const TRIALS_PER_POINT = 3;

function computeMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function buildWorkerCounts(maxWorkers: number): number[] {
  const capped = Math.max(1, Math.min(32, Math.floor(maxWorkers)));
  const counts: number[] = [];
  let n = 1;
  while (n <= capped) {
    counts.push(n);
    n *= 2;
  }
  if (counts[counts.length - 1] !== capped) {
    counts.push(capped);
  }
  return counts;
}

/**
 * Spawns N real Web Workers in parallel, waits for all N to finish the split workload,
 * and terminates every worker in a finally block so there are zero leaks.
 */
function runParallelBatch(
  workerCount: number,
  upperLimit: number,
  activeWorkers: Set<Worker>,
  signal?: AbortSignal
): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Calibration aborted', 'AbortError'));
      return;
    }

    const batchWorkers: Worker[] = [];
    let settled = false;
    let completed = 0;
    const batchStart = performance.now();

    const cleanupAll = () => {
      for (const w of batchWorkers) {
        try {
          w.terminate();
        } catch {
          // Ignore termination errors
        }
        activeWorkers.delete(w);
      }
      signal?.removeEventListener('abort', handleAbort);
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanupAll();
      reject(new DOMException('Calibration aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', handleAbort, { once: true });

    try {
      for (let i = 0; i < workerCount; i++) {
        const worker = new Worker(
          new URL('./calibration.worker.ts', import.meta.url),
          { type: 'module' }
        );
        batchWorkers.push(worker);
        activeWorkers.add(worker);

        worker.onmessage = (_evt: MessageEvent<CalibrationWorkerResponse>) => {
          if (settled) return;
          completed++;
          if (completed === workerCount) {
            const totalDuration = performance.now() - batchStart;
            settled = true;
            cleanupAll();
            resolve(totalDuration);
          }
        };

        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          cleanupAll();
          reject(new Error(err.message || 'Calibration worker failed'));
        };

        const payload: CalibrationWorkerRequest = {
          workerId: i,
          workerCount,
          upperLimit,
        };
        worker.postMessage(payload);
      }
    } catch (error) {
      if (!settled) {
        settled = true;
        cleanupAll();
        reject(error);
      }
    }
  });
}

/**
 * Runs a real multi-core calibration benchmark across [1, 2, 4, ... maxWorkers].
 * 1) Discards a warm-up run so JIT & worker startup are primed.
 * 2) Runs 3 trials per worker count and takes the median duration.
 * 3) Computes Speedup = T1 / TN and Efficiency = Speedup / N.
 */
export async function calibrate(
  maxWorkers: number,
  signal?: AbortSignal
): Promise<CalibrationRunResult> {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not supported in this browser.');
  }

  const activeWorkers = new Set<Worker>();

  const abortCleanup = () => {
    for (const w of activeWorkers) {
      try {
        w.terminate();
      } catch {
        // Ignore
      }
    }
    activeWorkers.clear();
  };

  signal?.addEventListener('abort', abortCleanup, { once: true });

  try {
    // 1. Warm-up run (discarded)
    await runParallelBatch(1, WARMUP_UPPER_LIMIT, activeWorkers, signal);

    const counts = buildWorkerCounts(maxWorkers);
    const rawDurations: Array<{ workers: number; medianMs: number }> = [];

    // 2. Measure 3 trials per worker count and take the median
    for (const count of counts) {
      const trials: number[] = [];
      for (let t = 0; t < TRIALS_PER_POINT; t++) {
        const ms = await runParallelBatch(
          count,
          BENCHMARK_UPPER_LIMIT,
          activeWorkers,
          signal
        );
        trials.push(ms);
      }
      rawDurations.push({ workers: count, medianMs: computeMedian(trials) });
    }

    const t1 = rawDurations[0]?.medianMs || 1;

    // 3. Calculate real Speedup and Efficiency
    const results: CalibrationPoint[] = rawDurations.map(({ workers, medianMs }) => {
      const safeTime = Math.max(0.1, medianMs);
      const speedup = Number((t1 / safeTime).toFixed(2));
      const efficiency = Number((speedup / workers).toFixed(2));
      return {
        workers,
        timeMs: Number(safeTime.toFixed(1)),
        speedup,
        efficiency,
      };
    });

    let bestPoint = results[0];
    for (const point of results) {
      if (point.speedup > bestPoint.speedup) {
        bestPoint = point;
      }
    }

    console.info('[PDSLB Calibration] Real Web Worker Benchmark Results:');
    console.table(results);

    return {
      results,
      bestWorkerCount: bestPoint.workers,
      bestSpeedup: bestPoint.speedup,
      ts: Date.now(),
    };
  } finally {
    signal?.removeEventListener('abort', abortCleanup);
    abortCleanup();
  }
}

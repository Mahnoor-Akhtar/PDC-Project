/**
 * Pure metric calculation helpers shared across Problem, Simulator, Arena, and Results.
 * Each function includes its mathematical formula for CS-424 viva clarity.
 */

import type { ExecutionSegment } from './types';

/**
 * Makespan = max(segment.endMs) across all executed segments (wall-clock completion time).
 */
export function computeMakespanMs(segments: ExecutionSegment[]): number {
  if (segments.length === 0) return 0;
  let maxEnd = 0;
  for (const seg of segments) {
    if (seg.endMs > maxEnd) maxEnd = seg.endMs;
  }
  return maxEnd;
}

/**
 * Per-Worker Busy Time = sum of (endMs - startMs) for segments executed on worker w.
 */
export function computePerWorkerBusyMs(
  segments: ExecutionSegment[],
  workerCount: number
): number[] {
  const busy = new Array<number>(workerCount).fill(0);
  for (const seg of segments) {
    if (seg.workerId >= 0 && seg.workerId < workerCount) {
      busy[seg.workerId] += Math.max(0, seg.endMs - seg.startMs);
    }
  }
  return busy;
}

/**
 * Per-Worker Utilization (%) = (busyMs[w] / elapsedMs) * 100, clamped to [0, 100].
 * Overall Utilization (%) = (sum(busyMs) / (elapsedMs * workerCount)) * 100.
 */
export function computeUtilization(
  perWorkerBusyMs: number[],
  elapsedMs: number
): { perWorkerPct: number[]; overallPct: number } {
  const workers = perWorkerBusyMs.length || 1;
  if (elapsedMs <= 0) {
    return { perWorkerPct: new Array<number>(workers).fill(0), overallPct: 0 };
  }
  const perWorkerPct = perWorkerBusyMs.map((b) =>
    Math.min(100, Math.max(0, (b / elapsedMs) * 100))
  );
  const totalBusy = perWorkerBusyMs.reduce((acc, b) => acc + b, 0);
  const overallPct = Math.min(100, Math.max(0, (totalBusy / (elapsedMs * workers)) * 100));
  return { perWorkerPct, overallPct };
}

/**
 * Throughput (tasks/sec) = completedTasks / (elapsedMs / 1000).
 */
export function computeThroughput(completedTasks: number, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return completedTasks / (elapsedMs / 1000);
}

/**
 * Load Imbalance Ratio = max(busyMs) / mean(busyMs).
 * 1.00 = perfectly balanced load across all workers; higher values indicate skew.
 */
export function computeImbalanceRatio(perWorkerBusyMs: number[]): number {
  if (perWorkerBusyMs.length === 0) return 1;
  const total = perWorkerBusyMs.reduce((acc, b) => acc + b, 0);
  const mean = total / perWorkerBusyMs.length;
  if (mean <= 0) return 1;
  const maxBusy = Math.max(...perWorkerBusyMs);
  return maxBusy / mean;
}

/**
 * Speedup = T_seq / T_parallel.
 */
export function computeSpeedup(seqMs: number, parallelMs: number): number {
  if (seqMs <= 0 || parallelMs <= 0) return 0;
  return seqMs / parallelMs;
}

/**
 * Parallel Efficiency = Speedup / N (as ratio 0..1, or multiply by 100 for %).
 */
export function computeEfficiency(speedup: number, workers: number): number {
  if (workers <= 0) return 0;
  return speedup / workers;
}

/**
 * Overhead Share = (makespan * N - sum(perWorkerBusyMs)) / (makespan * N).
 * Represents the fraction of total core-time spent idle, dispatching, or communicating.
 */
export function computeOverheadShare(
  makespanMs: number,
  perWorkerBusyMs: number[]
): number {
  const n = perWorkerBusyMs.length;
  if (makespanMs <= 0 || n <= 0) return 0;
  const capacity = makespanMs * n;
  const totalBusy = perWorkerBusyMs.reduce((a, b) => a + b, 0);
  return Math.max(0, Math.min(1, (capacity - totalBusy) / capacity));
}

/**
 * Average Dispatch Latency = mean(startMs - dispatchMs) across all slices.
 */
export function computeAvgDispatchLatency(segments: ExecutionSegment[]): number {
  if (segments.length === 0) return 0;
  let sum = 0;
  for (const s of segments) {
    sum += Math.max(0, s.startMs - s.dispatchMs);
  }
  return sum / segments.length;
}

/**
 * Karp-Flatt Serial Fraction: e = (1/S - 1/N) / (1 - 1/N) for N > 1.
 * Estimates the effective sequential fraction from measured Speedup S on N workers.
 */
export function computeKarpFlatt(speedup: number, workers: number): number | null {
  if (workers <= 1 || speedup <= 0) return null;
  const raw = (1 / speedup - 1 / workers) / (1 - 1 / workers);
  return Math.max(0, Math.min(1, raw));
}

/**
 * Amdahl's Law: S(N, P) = 1 / ((1 - P) + P / N), where P is the parallel fraction [0..1].
 */
export function computeAmdahlSpeedup(parallelFractionP: number, workers: number): number {
  const p = Math.max(0, Math.min(1, parallelFractionP));
  const n = Math.max(1, workers);
  return 1 / (1 - p + p / n);
}

/**
 * Computes Median and Interquartile Range (IQR = Q3 - Q1) for repeated benchmark runs.
 */
export function computeMedianAndIqr(values: number[]): { median: number; iqr: number } {
  if (values.length === 0) return { median: 0, iqr: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p: number): number => {
    const pos = (sorted.length - 1) * p;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  };
  const median = q(0.5);
  const iqr = Math.max(0, q(0.75) - q(0.25));
  return { median, iqr };
}

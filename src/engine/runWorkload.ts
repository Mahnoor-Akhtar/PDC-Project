/**
 * Event-driven parallel Web Worker runner and sequential baseline measurer.
 * - Warms up all workers BEFORE t0 so startup cost never inflates makespan.
 * - Supports pause / resume (excluding paused intervals from active elapsed time) and abort.
 * - Throttles UI snapshot callbacks via requestAnimationFrame or fixed ms intervals.
 * - Terminates all workers on finish, abort, or unmount.
 */

import { emitEngineEvent } from './eventBus';
import { computeAvgDispatchLatency, computePerWorkerBusyMs } from './metrics';
import { createScheduler, type SchedulerInstance } from './schedulers';
import type {
  ExecutionSegment,
  InternalStrategyId,
  MsPerUnitMap,
  RunResult,
  SequentialBaseline,
  Task,
  WorkItem,
  WorkerRequest,
  WorkerResponse,
} from './types';

export interface RunController {
  pause: () => void;
  resume: () => void;
  abort: () => void;
  isPaused: () => boolean;
  isAborted: () => boolean;
  onStateChange: (cb: () => void) => () => void;
}

export function createRunController(): RunController {
  let paused = false;
  let aborted = false;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const l of listeners) l();
  };

  return {
    pause() {
      if (!paused && !aborted) {
        paused = true;
        notify();
      }
    },
    resume() {
      if (paused && !aborted) {
        paused = false;
        notify();
      }
    },
    abort() {
      if (!aborted) {
        aborted = true;
        paused = false;
        notify();
      }
    },
    isPaused: () => paused,
    isAborted: () => aborted,
    onStateChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

export interface LiveRunSnapshot {
  activeElapsedMs: number;
  paused: boolean;
  pendingCount: number;
  runningCount: number;
  doneCount: number;
  totalCount: number;
  perWorkerBusyMs: number[];
  perWorkerTasksCompleted: number[];
  segments: ExecutionSegment[];
  stealCount: number;
  messageCount: number;
}

export interface RunScheduledOptions {
  tasks: Task[];
  workerCount: number;
  scheduler: SchedulerInstance | InternalStrategyId;
  controller?: RunController;
  signal?: AbortSignal;
  /** Minimum ms between React UI snapshots (~80ms = ~12Hz for Simulator, ~250ms = 4Hz for Arena) */
  snapshotIntervalMs?: number;
  onSnapshot?: (snapshot: LiveRunSnapshot) => void;
}

const INACTIVITY_TIMEOUT_MS = 10_000;

function warmupWorker(worker: Worker, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Worker warmup timed out after 10s with no response.'));
    }, INACTIVITY_TIMEOUT_MS);

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', onMsg);
      worker.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Run aborted', 'AbortError'));
    };

    const onMsg = (evt: MessageEvent<WorkerResponse>) => {
      if (evt.data.type === 'warmup_done') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      }
    };
    const onErr = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(err.message || 'Worker warmup error'));
    };

    worker.addEventListener('message', onMsg);
    worker.addEventListener('error', onErr);
    signal?.addEventListener('abort', onAbort, { once: true });
    const req: WorkerRequest = { type: 'warmup' };
    worker.postMessage(req);
  });
}

/**
 * Executes tasks across a pool of `workerCount` warm Web Workers driven by `scheduler`.
 */
export async function runScheduled({
  tasks,
  workerCount,
  scheduler: schedulerInput,
  controller,
  signal,
  snapshotIntervalMs = 80,
  onSnapshot,
}: RunScheduledOptions): Promise<RunResult> {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not supported in this browser.');
  }

  const count = Math.max(1, Math.floor(Number.isFinite(workerCount) ? workerCount : 1));
  const scheduler =
    typeof schedulerInput === 'string'
      ? createScheduler(schedulerInput)
      : schedulerInput;

  if (tasks.length === 0) {
    return {
      strategyId: scheduler.id,
      workers: count,
      tasks: [],
      segments: [],
      makespanMs: 0,
      perWorkerBusyMs: new Array<number>(count).fill(0),
      perWorkerTasksCompleted: new Array<number>(count).fill(0),
      schedulerDecisionMs: 0,
      messageCount: 0,
      stealCount: 0,
      stolenTaskCount: 0,
      avgDispatchLatencyMs: 0,
      avgReturnLatencyMs: 0,
      checksum: 0,
    };
  }

  const workers: Worker[] = [];
  const taskMap = new Map<number, Task>(tasks.map((t) => [t.id, t]));
  const completedUnitsByTask = new Map<number, number>();
  const dispatchedTasksSet = new Set<number>();
  const doneTasksSet = new Set<number>();

  let rafHandle = 0;
  let watchdogTimer = 0;
  let unsubController: (() => void) | null = null;

  const terminateAll = () => {
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = 0;
    }
    if (rafHandle) {
      cancelAnimationFrame(rafHandle);
      rafHandle = 0;
    }
    if (unsubController) {
      unsubController();
      unsubController = null;
    }
    for (const w of workers) {
      try {
        w.terminate();
      } catch {
        // Ignore
      }
    }
  };

  try {
    // 1. Spawn and warm up all workers BEFORE starting timed clock t0
    for (let i = 0; i < count; i++) {
      workers.push(
        new Worker(new URL('./task.worker.ts', import.meta.url), { type: 'module' })
      );
    }

    if (signal?.aborted || controller?.isAborted()) {
      throw new DOMException('Run aborted', 'AbortError');
    }

    await Promise.all(workers.map((w) => warmupWorker(w, signal)));

    if (signal?.aborted || controller?.isAborted()) {
      throw new DOMException('Run aborted', 'AbortError');
    }

    // 2. Initialize scheduler and common timeline origin
    const schedStart = performance.now();
    scheduler.init(tasks, count);
    let schedulerDecisionMs = performance.now() - schedStart;

    const mainOriginPlusT0 = performance.timeOrigin + performance.now();
    const t0 = performance.now();
    let pausedTotalMs = 0;
    let pauseStartPerfMs: number | null = null;

    const activeElapsedNow = (): number => {
      const extraPause =
        pauseStartPerfMs !== null ? performance.now() - pauseStartPerfMs : 0;
      return Math.max(0, performance.now() - t0 - pausedTotalMs - extraPause);
    };

    const segments: ExecutionSegment[] = [];
    const perWorkerTasksCompleted = new Array<number>(count).fill(0);
    const inFlightTasksPerWorker = new Array<number>(count).fill(0);
    const dispatchTimePerWorker = new Array<number>(count).fill(0);
    const workerBusyAcc = new Array<number>(count).fill(0);

    let activeWorkers = 0;
    let messageCount = 0;
    let combinedChecksum = 0;
    let lastSnapshotEmitMs = 0;

    emitEngineEvent({
      type: 'runStart',
      strategyId: scheduler.id,
      workers: count,
      taskCount: tasks.length,
    });

    const buildSnapshot = (): LiveRunSnapshot => {
      const doneCount = doneTasksSet.size;
      const inFlightTotal = inFlightTasksPerWorker.reduce((a, b) => a + b, 0);
      const runningCount = Math.min(count, inFlightTotal);
      const pendingCount = Math.max(0, tasks.length - doneCount - runningCount);
      return {
        activeElapsedMs: activeElapsedNow(),
        paused: Boolean(controller?.isPaused()),
        pendingCount,
        runningCount,
        doneCount,
        totalCount: tasks.length,
        perWorkerBusyMs: [...workerBusyAcc],
        perWorkerTasksCompleted: [...perWorkerTasksCompleted],
        segments: [...segments],
        stealCount: scheduler.stats().stealCount,
        messageCount,
      };
    };

    const scheduleSnapshot = (force = false) => {
      if (!onSnapshot) return;
      const now = performance.now();
      if (force || now - lastSnapshotEmitMs >= snapshotIntervalMs) {
        if (!rafHandle) {
          rafHandle = requestAnimationFrame(() => {
            rafHandle = 0;
            lastSnapshotEmitMs = performance.now();
            onSnapshot(buildSnapshot());
          });
        }
      }
    };

    return await new Promise<RunResult>((resolve, reject) => {
      let settled = false;

      const clearWatchdog = () => {
        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = 0;
        }
      };

      const resetWatchdog = () => {
        clearWatchdog();
        if (settled || controller?.isPaused()) return;
        watchdogTimer = window.setTimeout(() => {
          if (settled || controller?.isPaused()) return;
          settled = true;
          signal?.removeEventListener('abort', onAbortSignal);
          terminateAll();
          reject(
            new Error(
              'Watchdog timeout: no worker progress event received for 10 seconds.'
            )
          );
        }, INACTIVITY_TIMEOUT_MS);
      };

      const failAbort = () => {
        if (settled) return;
        settled = true;
        terminateAll();
        reject(new DOMException('Run aborted', 'AbortError'));
      };

      const finishRun = () => {
        if (settled) return;
        settled = true;
        clearWatchdog();
        signal?.removeEventListener('abort', onAbortSignal);
        let maxEnd = 0;
        for (const seg of segments) {
          if (seg.endMs > maxEnd) maxEnd = seg.endMs;
        }
        const makespanMs = Math.max(0.1, activeElapsedNow(), maxEnd);
        const perWorkerBusyMs = computePerWorkerBusyMs(segments, count);
        const finalStats = scheduler.stats();
        emitEngineEvent({
          type: 'runEnd',
          strategyId: scheduler.id,
          makespanMs,
        });
        onSnapshot?.(buildSnapshot());
        resolve({
          strategyId: scheduler.id,
          workers: count,
          tasks,
          segments,
          makespanMs,
          perWorkerBusyMs,
          perWorkerTasksCompleted,
          schedulerDecisionMs,
          messageCount,
          stealCount: finalStats.stealCount,
          stolenTaskCount: finalStats.stolenTaskCount,
          avgDispatchLatencyMs: computeAvgDispatchLatency(segments),
          avgReturnLatencyMs:
            segments.length > 0
              ? segments.reduce((s, seg) => s + Math.max(0, seg.receiveMs - seg.endMs), 0) /
                segments.length
              : 0,
          checksum: combinedChecksum,
        });
      };

      const onAbortSignal = () => failAbort();
      signal?.addEventListener('abort', onAbortSignal, { once: true });

      const dispatchToWorker = (workerId: number) => {
        if (settled || controller?.isPaused() || controller?.isAborted() || signal?.aborted) {
          return;
        }
        if (inFlightTasksPerWorker[workerId] > 0) return;

        const dStart = performance.now();
        const batch: WorkItem[] | null = scheduler.next(workerId);
        schedulerDecisionMs += performance.now() - dStart;

        const stats = scheduler.stats();
        if (stats.lastSteal) {
          emitEngineEvent({
            type: 'steal',
            thiefWorkerId: stats.lastSteal.thiefWorkerId,
            victimWorkerId: stats.lastSteal.victimWorkerId,
            taskId: stats.lastSteal.taskId,
          });
        }

        if (!batch || batch.length === 0) {
          return;
        }

        const dispatchRelMs = activeElapsedNow();
        dispatchTimePerWorker[workerId] = dispatchRelMs;
        inFlightTasksPerWorker[workerId] = batch.length;
        for (const item of batch) {
          dispatchedTasksSet.add(item.taskId);
        }
        activeWorkers++;
        messageCount++;
        resetWatchdog();

        emitEngineEvent({
          type: 'dispatch',
          workerId,
          taskId: batch[0].taskId,
          units: batch.reduce((s, b) => s + (b.toUnit - b.fromUnit), 0),
          stolen: batch.some((b) => b.stolen),
        });

        const req: WorkerRequest = {
          type: 'run',
          workerId,
          items: batch,
        };
        workers[workerId].postMessage(req);
      };

      // Attach listeners to each worker
      workers.forEach((worker, workerId) => {
        worker.onmessage = (evt: MessageEvent<WorkerResponse>) => {
          if (settled) return;
          const msg = evt.data;
          if (msg.type !== 'batch_done') return;

          resetWatchdog();
          const receiveRelMs = activeElapsedNow();
          const dispatchRelMs = dispatchTimePerWorker[workerId];
          activeWorkers = Math.max(0, activeWorkers - 1);
          inFlightTasksPerWorker[workerId] = 0;

          const cStart = performance.now();
          scheduler.onComplete(workerId, msg.results);
          schedulerDecisionMs += performance.now() - cStart;

          for (const res of msg.results) {
            const task = taskMap.get(res.taskId);
            const totalUnits = task?.units ?? res.toUnit;

            // Convert worker absolute timestamps relative to main-thread t0, guarding NaN/negative clocks
            const absStartValid =
              typeof res.startAbsMs === 'number' && Number.isFinite(res.startAbsMs);
            const absEndValid =
              typeof res.endAbsMs === 'number' && Number.isFinite(res.endAbsMs);

            const candStart = absStartValid
              ? res.startAbsMs - mainOriginPlusT0 - pausedTotalMs
              : dispatchRelMs;
            const rawStart = Math.max(0, dispatchRelMs, Number.isFinite(candStart) ? candStart : dispatchRelMs);
            const candEnd = absEndValid
              ? res.endAbsMs - mainOriginPlusT0 - pausedTotalMs
              : receiveRelMs;
            const rawEnd = Math.max(
              rawStart + 0.05,
              Number.isFinite(candEnd) ? candEnd : receiveRelMs
            );
            const dur = Math.max(0.05, rawEnd - rawStart);

            workerBusyAcc[workerId] += dur;
            combinedChecksum = (combinedChecksum + res.checksum) | 0;

            const prevUnits = completedUnitsByTask.get(res.taskId) ?? 0;
            const addedUnits = res.toUnit - res.fromUnit;
            const newUnits = prevUnits + addedUnits;
            completedUnitsByTask.set(res.taskId, newUnits);

            if (newUnits >= totalUnits && !doneTasksSet.has(res.taskId)) {
              doneTasksSet.add(res.taskId);
              perWorkerTasksCompleted[workerId]++;
            }

            const segment: ExecutionSegment = {
              taskId: res.taskId,
              workerId,
              kind: res.kind,
              fromUnit: res.fromUnit,
              toUnit: res.toUnit,
              totalTaskUnits: totalUnits,
              sliceIndex: res.sliceIndex,
              stolen: res.stolen,
              dispatchMs: dispatchRelMs,
              startMs: rawStart,
              endMs: rawEnd,
              receiveMs: receiveRelMs,
              durationMs: dur,
              checksum: res.checksum,
            };
            segments.push(segment);

            emitEngineEvent({
              type: 'result',
              workerId,
              segment,
            });
          }

          scheduleSnapshot(doneTasksSet.size === tasks.length);

          if (controller?.isPaused()) return;
          // Wake this worker plus any idle workers in case onComplete re-queued work (e.g. Round Robin)
          for (let w = 0; w < count; w++) {
            dispatchToWorker(w);
          }

          if (activeWorkers === 0) {
            finishRun();
          }
        };

        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbortSignal);
          terminateAll();
          reject(new Error(err.message || 'Task worker crashed'));
        };

        worker.onmessageerror = () => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbortSignal);
          terminateAll();
          reject(new Error('Task worker failed to deserialize message.'));
        };
      });

      if (controller) {
        unsubController = controller.onStateChange(() => {
          if (controller.isAborted()) {
            failAbort();
            return;
          }
          if (controller.isPaused()) {
            clearWatchdog();
            if (pauseStartPerfMs === null) {
              pauseStartPerfMs = performance.now();
            }
            scheduleSnapshot(true);
          } else {
            if (pauseStartPerfMs !== null) {
              pausedTotalMs += performance.now() - pauseStartPerfMs;
              pauseStartPerfMs = null;
            }
            resetWatchdog();
            scheduleSnapshot(true);
            for (let w = 0; w < count; w++) {
              dispatchToWorker(w);
            }
            if (activeWorkers === 0) {
              finishRun();
            }
          }
        });
      }

      // Kick off initial dispatch on all workers and start watchdog
      resetWatchdog();
      for (let w = 0; w < count; w++) {
        dispatchToWorker(w);
      }
      if (activeWorkers === 0) {
        finishRun();
      } else {
        scheduleSnapshot(true);
      }
    });
  } finally {
    terminateAll();
  }
}

const baselineCache = new Map<string, SequentialBaseline>();

/**
 * Computes sequential baseline T_seq on ONE warm worker.
 * - If estimated work <= 3000ms: runs the full task set ('full').
 * - Otherwise: runs a stratified sample (>= 5% of total units and >= 300ms) and extrapolates linearly ('extrapolated').
 * Results are cached per workloadKey.
 */
export async function getSequentialBaseline(
  tasks: Task[],
  workloadKey: string,
  msPerUnit: MsPerUnitMap,
  signal?: AbortSignal,
  forceFull = false
): Promise<SequentialBaseline> {
  const cached = baselineCache.get(workloadKey);
  if (cached && (!forceFull || cached.method === 'full')) {
    return cached;
  }

  const totalUnits = tasks.reduce((s, t) => s + t.units, 0);
  const estMs = tasks.reduce((s, t) => s + t.units * msPerUnit[t.kind], 0);

  if (forceFull || estMs <= 3000) {
    const res = await runScheduled({
      tasks,
      workerCount: 1,
      scheduler: 'sequential',
      signal,
    });
    const baseline: SequentialBaseline = {
      workloadKey,
      ms: res.makespanMs,
      method: 'full',
      sampleUnits: totalUnits,
      totalUnits,
      checksum: res.checksum,
    };
    baselineCache.set(workloadKey, baseline);
    return baseline;
  }

  // Stratified sample: pick tasks evenly across arrival order covering >= 5% units and >= 300ms
  const avgMsPerUnit = estMs / Math.max(1, totalUnits);
  const minUnitsFor300Ms = Math.ceil(350 / Math.max(0.02, avgMsPerUnit));
  const targetSampleUnits = Math.max(Math.ceil(totalUnits * 0.06), minUnitsFor300Ms);

  const step = Math.max(1, Math.floor(tasks.length / Math.max(4, Math.round(tasks.length * 0.1))));
  const sampleTasks: Task[] = [];
  let sampleUnits = 0;

  for (let offset = 0; offset < step && sampleUnits < targetSampleUnits; offset++) {
    for (let i = offset; i < tasks.length && sampleUnits < targetSampleUnits; i += step) {
      sampleTasks.push(tasks[i]);
      sampleUnits += tasks[i].units;
    }
  }

  const sampleRes = await runScheduled({
    tasks: sampleTasks,
    workerCount: 1,
    scheduler: 'sequential',
    signal,
  });

  const extrapolatedMs =
    sampleUnits > 0 ? sampleRes.makespanMs * (totalUnits / sampleUnits) : estMs;

  const baseline: SequentialBaseline = {
    workloadKey,
    ms: extrapolatedMs,
    method: 'extrapolated',
    sampleUnits,
    totalUnits,
    checksum: sampleRes.checksum,
  };
  baselineCache.set(workloadKey, baseline);
  return baseline;
}

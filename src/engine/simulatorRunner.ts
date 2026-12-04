/**
 * Persistent Simulator execution manager.
 * Lives outside React components so Web Worker runs keep executing across tab switches
 * and only stop on Reset, explicit abort, or page unload.
 */

import {
  computeAvgDispatchLatency,
  computeEfficiency,
  computeImbalanceRatio,
  computeOverheadShare,
  computeSpeedup,
  computeUtilization,
} from './metrics';
import { createRunController, getSequentialBaseline, runScheduled, type RunController } from './runWorkload';
import { SCHEDULERS } from './schedulers';
import type { RunRecord } from './types';
import { calibrateUnitCosts, generateWorkload } from './workload';
import { useSystemStore } from '../store/useSystemStore';

let currentController: RunController | null = null;
let currentAbort: AbortController | null = null;
let unsubscribeCtrl: (() => void) | null = null;
let activeRunToken = 0;

function cleanupRunHandles(): void {
  if (unsubscribeCtrl) {
    unsubscribeCtrl();
    unsubscribeCtrl = null;
  }
  currentAbort?.abort();
  currentAbort = null;
  currentController?.abort();
  currentController = null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    cleanupRunHandles();
  });
}

export async function startSimulatorRun(): Promise<void> {
  cleanupRunHandles();
  const runToken = ++activeRunToken;

  const store = useSystemStore.getState();
  const settings = store.simulatorSettings;
  const workerCount = Math.max(1, Math.min(store.maxWorkers, settings.workers));

  const controller = createRunController();
  const abortController = new AbortController();
  currentController = controller;
  currentAbort = abortController;

  unsubscribeCtrl = controller.onStateChange(() => {
    if (runToken !== activeRunToken) return;
    const prevStatus = useSystemStore.getState().simulatorLive.status;
    if (prevStatus === 'done' || prevStatus === 'error' || prevStatus === 'idle') return;
    useSystemStore.getState().setSimulatorLive({
      status: controller.isPaused() ? 'paused' : 'running',
    });
  });

  store.setSimulatorLive({
    status: 'running',
    activeElapsedMs: 0,
    pendingCount: settings.taskCount,
    runningCount: 0,
    doneCount: 0,
    totalCount: settings.taskCount,
    perWorkerBusyMs: new Array<number>(workerCount).fill(0),
    segments: [],
    scaledDownNote: null,
    latestSummary: null,
    error: null,
  });

  try {
    let unitCosts = useSystemStore.getState().msPerUnit;
    if (!unitCosts) {
      unitCosts = await calibrateUnitCosts(abortController.signal);
      if (abortController.signal.aborted || runToken !== activeRunToken) return;
      useSystemStore.getState().setMsPerUnit(unitCosts);
    }

    // Scale workload deterministically so user sees live Gantt flow & Pause/Resume works cleanly,
    // while strictly honoring the 120s single-thread cap.
    const targetSingleMs = Math.min(120_000, Math.max(1600, settings.taskCount * 36));
    const workload = generateWorkload({
      count: settings.taskCount,
      type: settings.taskType,
      seed: 42401,
      msPerUnit: unitCosts,
      targetSingleThreadMs: targetSingleMs,
    });

    const scaledDownNote = workload.scaledDown
      ? 'Workload automatically scaled to fit under the 120s single-worker safety cap.'
      : null;

    useSystemStore.getState().setSimulatorLive({
      scaledDownNote,
      totalCount: workload.tasks.length,
      pendingCount: workload.tasks.length,
    });

    const result = await runScheduled({
      tasks: workload.tasks,
      workerCount,
      scheduler: settings.algorithm,
      controller,
      signal: abortController.signal,
      snapshotIntervalMs: 65,
      onSnapshot: (snap) => {
        if (runToken !== activeRunToken) return;
        useSystemStore.getState().setSimulatorLive({
          status: snap.paused ? 'paused' : 'running',
          activeElapsedMs: snap.activeElapsedMs,
          pendingCount: snap.pendingCount,
          runningCount: snap.runningCount,
          doneCount: snap.doneCount,
          totalCount: snap.totalCount,
          perWorkerBusyMs: snap.perWorkerBusyMs,
          segments: snap.segments,
        });
      },
    });

    if (abortController.signal.aborted || runToken !== activeRunToken) return;

    const imbalanceRatio = computeImbalanceRatio(result.perWorkerBusyMs);
    const utilization = computeUtilization(result.perWorkerBusyMs, result.makespanMs);
    const overheadShare = computeOverheadShare(result.makespanMs, result.perWorkerBusyMs);
    const avgDispatchLatencyMs = computeAvgDispatchLatency(result.segments);

    // Measure or retrieve cached sequential baseline for true Speedup & Efficiency
    const baseline = await getSequentialBaseline(
      workload.tasks,
      workload.workloadKey,
      unitCosts,
      abortController.signal
    );

    if (abortController.signal.aborted || runToken !== activeRunToken) return;

    const speedup = computeSpeedup(baseline.ms, result.makespanMs);
    const efficiency = computeEfficiency(speedup, workerCount);

    const algoMeta = SCHEDULERS.find((s) => s.id === settings.algorithm);
    const record: RunRecord = {
      id: `${Date.now()}-${settings.algorithm}`,
      source: 'simulator',
      algorithm: settings.algorithm,
      algorithmName: algoMeta?.name ?? settings.algorithm,
      workers: workerCount,
      taskCount: workload.tasks.length,
      workloadType: settings.taskType,
      makespanMs: result.makespanMs,
      seqMs: baseline.ms,
      seqMethod: baseline.method,
      speedup,
      efficiency,
      utilization: utilization.overallPct,
      perWorkerBusyMs: result.perWorkerBusyMs,
      imbalanceRatio,
      overheadShare,
      steals: result.stealCount,
      messages: result.messageCount,
      schedulerDecisionMs: result.schedulerDecisionMs,
      avgDispatchLatencyMs,
      checksum: result.checksum,
      ts: Date.now(),
    };

    useSystemStore.getState().addRunRecord(record);
    useSystemStore.getState().setSimulatorLive({
      status: 'done',
      activeElapsedMs: result.makespanMs,
      pendingCount: 0,
      runningCount: 0,
      doneCount: workload.tasks.length,
      totalCount: workload.tasks.length,
      perWorkerBusyMs: result.perWorkerBusyMs,
      segments: result.segments,
      latestSummary: {
        speedup,
        efficiency,
        imbalanceRatio,
        seqMethod: baseline.method,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (abortController.signal.aborted || runToken !== activeRunToken) return;
    const msg = err instanceof Error ? err.message : 'Simulation failed.';
    useSystemStore.getState().setSimulatorLive({
      status: 'error',
      error: msg,
    });
  } finally {
    if (runToken === activeRunToken && unsubscribeCtrl) {
      unsubscribeCtrl();
      unsubscribeCtrl = null;
    }
  }
}

export function pauseSimulatorRun(): void {
  currentController?.pause();
}

export function resumeSimulatorRun(): void {
  currentController?.resume();
}

export function resetSimulatorRun(): void {
  activeRunToken += 1;
  cleanupRunHandles();
  const settings = useSystemStore.getState().simulatorSettings;
  const maxWorkers = useSystemStore.getState().maxWorkers;
  const workers = Math.max(1, Math.min(maxWorkers, settings.workers));
  useSystemStore.getState().setSimulatorLive({
    status: 'idle',
    activeElapsedMs: 0,
    pendingCount: 0,
    runningCount: 0,
    doneCount: 0,
    totalCount: settings.taskCount,
    perWorkerBusyMs: new Array<number>(workers).fill(0),
    segments: [],
    scaledDownNote: null,
    latestSummary: null,
    error: null,
  });
}

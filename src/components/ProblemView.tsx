import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeEfficiency,
  computeImbalanceRatio,
  computeOverheadShare,
  computeSpeedup,
} from '../engine/metrics';
import { runScheduled } from '../engine/runWorkload';
import { calibrateUnitCosts, generateSkewedProblemWorkload } from '../engine/workload';
import { useSystemStore } from '../store/useSystemStore';
import { HexCrystalCard } from './HexCrystalCard';
import {
  BoltIcon,
  CheckCircleIcon,
  ChipSolidIcon,
  CpuNumberChipIcon,
  GaugeIcon,
  RocketIcon,
  ScaleIcon,
  WarningTriangleIcon,
} from './Icons';
import { SectionHeader } from './SectionHeader';
import './ProblemView.css';

type SegmentTone = 'magenta' | 'cyan' | 'violet' | 'lime';

interface CpuRowData {
  cpu: number;
  activeSegments: number;
  busyMs: number;
  tone: SegmentTone;
  overloaded?: boolean;
}

const TOTAL_SEGMENTS = 10;
const AFTER_TONES: SegmentTone[] = ['cyan', 'violet', 'lime', 'cyan'];

function busyToSegments(busyMs: number, referenceMs: number): number {
  if (busyMs <= 0 || referenceMs <= 0) return 0;
  const ratio = busyMs / referenceMs;
  const count = Math.round(ratio * TOTAL_SEGMENTS);
  return Math.max(1, Math.min(TOTAL_SEGMENTS, count));
}

const CpuLoadRow: React.FC<{
  row: CpuRowData;
  chipTone: 'magenta' | 'cyan';
}> = ({ row, chipTone }) => (
  <div
    className="cpu-load-row"
    title={`CPU ${row.cpu}: ${Math.round(row.busyMs)} ms busy (${row.activeSegments * 10}%)`}
  >
    <div className="cpu-chip-wrap">
      <CpuNumberChipIcon index={row.cpu} tone={chipTone} size={42} />
    </div>

    <div className={`cpu-bar-shell cpu-bar-shell--${chipTone}`}>
      {row.overloaded && (
        <div className="overload-callout" aria-label={`CPU ${row.cpu} Overloaded`}>
          <span className="overload-pill">Overloaded!</span>
          <svg className="overload-arrow" width="22" height="18" viewBox="0 0 22 18" fill="none">
            <path
              d="M2 2C11 2 17 7 18 15"
              stroke="#fda4af"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M14.5 12.2L18.2 15.6L20.4 11.2"
              stroke="#fda4af"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      <div
        className="cpu-segments"
        role="img"
        aria-label={`CPU ${row.cpu} load ${row.activeSegments * 10}%`}
      >
        {Array.from({ length: TOTAL_SEGMENTS }, (_, idx) => {
          const isLit = idx < row.activeSegments;
          return (
            <span
              key={idx}
              className={`cpu-segment ${isLit ? `is-lit is-lit--${row.tone}` : ''}`}
            />
          );
        })}
      </div>
    </div>
  </div>
);

export const ProblemView: React.FC = () => {
  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const setMsPerUnit = useSystemStore((s) => s.setMsPerUnit);
  const problem = useSystemStore((s) => s.problem);
  const setProblemState = useSystemStore((s) => s.setProblemState);

  const safeMaxWorkers = Number.isFinite(maxWorkers) && maxWorkers > 0 ? maxWorkers : 4;
  const laneCount = Math.min(4, Math.max(1, safeMaxWorkers));
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const [livePhase, setLivePhase] = useState<string | null>(null);
  const [liveBeforeRefMs, setLiveBeforeRefMs] = useState(0);
  const [liveAfterRefMs, setLiveAfterRefMs] = useState(0);

  const runComparison = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      setProblemState({
        status: 'running',
        lanes: laneCount,
        beforeBusyMs: new Array<number>(laneCount).fill(0),
        afterBusyMs: new Array<number>(laneCount).fill(0),
        beforeMakespanMs: null,
        afterMakespanMs: null,
        seqMs: null,
        beforeImbalance: null,
        afterImbalance: null,
        speedup: null,
        efficiency: null,
        overheadShare: null,
        error: null,
      });
      setLiveBeforeRefMs(0);
      setLiveAfterRefMs(0);

      if (typeof Worker === 'undefined') {
        throw new Error('Web Workers are not supported in this browser.');
      }

      setLivePhase('Calibrating...');
      let unitCosts = useSystemStore.getState().msPerUnit;
      if (!unitCosts) {
        unitCosts = await calibrateUnitCosts(ac.signal);
        if (ac.signal.aborted) return;
        setMsPerUnit(unitCosts);
      }

      const tasks = generateSkewedProblemWorkload(TOTAL_SEGMENTS, laneCount, unitCosts);

      // Step 1: BEFORE — static skewed assignment (run alone, never concurrently with After)
      setLivePhase('Running Before (static skewed)...');
      const beforeResult = await runScheduled({
        tasks,
        workerCount: laneCount,
        scheduler: 'static-skewed',
        signal: ac.signal,
        snapshotIntervalMs: 80,
        onSnapshot: (snap) => {
          setLiveBeforeRefMs(Math.max(1, snap.activeElapsedMs, ...snap.perWorkerBusyMs));
          setProblemState({ beforeBusyMs: snap.perWorkerBusyMs });
        },
      });
      if (ac.signal.aborted) return;

      const beforeImbalance = computeImbalanceRatio(beforeResult.perWorkerBusyMs);
      setLiveBeforeRefMs(beforeResult.makespanMs);
      setProblemState({
        beforeBusyMs: beforeResult.perWorkerBusyMs,
        beforeMakespanMs: beforeResult.makespanMs,
        beforeImbalance,
      });

      // Step 2: AFTER — dynamic load-balanced queue on identical workload & workers
      setLivePhase('Running After (dynamic queue)...');
      const afterResult = await runScheduled({
        tasks,
        workerCount: laneCount,
        scheduler: 'dynamic-queue',
        signal: ac.signal,
        snapshotIntervalMs: 80,
        onSnapshot: (snap) => {
          setLiveAfterRefMs(Math.max(1, snap.activeElapsedMs, ...snap.perWorkerBusyMs));
          setProblemState({ afterBusyMs: snap.perWorkerBusyMs });
        },
      });
      if (ac.signal.aborted) return;

      const afterImbalance = computeImbalanceRatio(afterResult.perWorkerBusyMs);
      setLiveAfterRefMs(afterResult.makespanMs);
      setProblemState({
        afterBusyMs: afterResult.perWorkerBusyMs,
        afterMakespanMs: afterResult.makespanMs,
        afterImbalance,
      });

      // Step 3: SEQUENTIAL — single worker baseline for real Speedup & Efficiency
      setLivePhase('Measuring 1-worker baseline...');
      const seqResult = await runScheduled({
        tasks,
        workerCount: 1,
        scheduler: 'fcfs',
        signal: ac.signal,
        snapshotIntervalMs: 120,
      });
      if (ac.signal.aborted) return;

      const seqMs = seqResult.makespanMs;
      const speedup = computeSpeedup(seqMs, afterResult.makespanMs);
      const efficiency = computeEfficiency(speedup, laneCount);
      const overheadShare = computeOverheadShare(
        afterResult.makespanMs,
        afterResult.perWorkerBusyMs
      );

      setProblemState({
        status: 'done',
        lanes: laneCount,
        beforeBusyMs: beforeResult.perWorkerBusyMs,
        afterBusyMs: afterResult.perWorkerBusyMs,
        beforeMakespanMs: beforeResult.makespanMs,
        afterMakespanMs: afterResult.makespanMs,
        seqMs,
        beforeImbalance,
        afterImbalance,
        speedup,
        efficiency,
        overheadShare,
        error: null,
      });
      setLivePhase(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (ac.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Benchmark failed.';
      setProblemState({ status: 'error', error: msg });
      setLivePhase(null);
    } finally {
      runningRef.current = false;
      if (ac.signal.aborted && useSystemStore.getState().problem.status === 'running') {
        setProblemState({ status: 'idle' });
      }
    }
  }, [laneCount, setMsPerUnit, setProblemState]);

  // Run automatically on first visit with StrictMode-safe micro-delay (only cancel pending timer on re-render)
  useEffect(() => {
    if (problem.status !== 'idle') return;
    const timer = window.setTimeout(() => {
      void runComparison();
    }, 30);
    return () => {
      window.clearTimeout(timer);
    };
  }, [problem.status, runComparison]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      runningRef.current = false;
      if (useSystemStore.getState().problem.status === 'running') {
        useSystemStore.getState().setProblemState({ status: 'idle' });
      }
    };
  }, []);

  const beforeRefMs = problem.beforeMakespanMs ?? liveBeforeRefMs;
  const afterRefMs = problem.afterMakespanMs ?? liveAfterRefMs;

  const beforeMaxBusy =
    problem.beforeBusyMs.length > 0 ? Math.max(...problem.beforeBusyMs) : 0;
  const beforeMeanBusy =
    problem.beforeBusyMs.length > 0
      ? problem.beforeBusyMs.reduce((a, b) => a + b, 0) / problem.beforeBusyMs.length
      : 0;

  const beforeRows: CpuRowData[] = Array.from({ length: laneCount }, (_, idx) => {
    const busyMs = problem.beforeBusyMs[idx] ?? 0;
    const isOverloaded =
      busyMs > 0 &&
      busyMs === beforeMaxBusy &&
      (problem.beforeImbalance !== null
        ? problem.beforeImbalance >= 1.4
        : beforeMeanBusy > 0 && busyMs >= beforeMeanBusy * 1.4);
    return {
      cpu: idx + 1,
      activeSegments: busyToSegments(busyMs, beforeRefMs),
      busyMs,
      tone: 'magenta',
      overloaded: isOverloaded,
    };
  });

  const afterRows: CpuRowData[] = Array.from({ length: laneCount }, (_, idx) => {
    const busyMs = problem.afterBusyMs[idx] ?? 0;
    return {
      cpu: idx + 1,
      activeSegments: busyToSegments(busyMs, afterRefMs),
      busyMs,
      tone: AFTER_TONES[idx % AFTER_TONES.length],
    };
  });

  const isDone = problem.status === 'done';
  const beforeTimeLabel =
    problem.beforeMakespanMs !== null ? `Before · ${Math.round(problem.beforeMakespanMs)}ms` : 'Before';
  const afterTimeLabel =
    problem.afterMakespanMs !== null ? `After · ${Math.round(problem.afterMakespanMs)}ms` : 'After';

  const footerText =
    problem.status === 'error'
      ? `Worker error: ${problem.error ?? 'Interrupted'}`
      : isDone && problem.beforeImbalance !== null && problem.afterImbalance !== null && problem.speedup !== null
      ? `Balanced Load: ${problem.beforeImbalance.toFixed(2)}× → ${problem.afterImbalance.toFixed(2)}× skew · ${problem.speedup.toFixed(2)}× faster`
      : livePhase ?? 'Preparing real Web Worker comparison...';

  return (
    <section className="problem-view" aria-label="Problem and Objectives">
      <SectionHeader leading="Problem &" accent="Objectives" />

      <div className="problem-grid">
        {/* Left Comparison Panel (Before vs After) */}
        <div className="comparison-panel neon-border-card flow-cyan">
          <div className="comparison-columns">
            {/* Before Column */}
            <div className="comparison-col">
              <div className="status-pill-badge status-pill-badge--before neon-flow-box flow-magenta">
                <WarningTriangleIcon size={18} />
                <span>{beforeTimeLabel}</span>
              </div>

              <div className="cpu-rows-box">
                {beforeRows.map((row) => (
                  <CpuLoadRow key={`before-${row.cpu}`} row={row} chipTone="magenta" />
                ))}
              </div>
            </div>

            {/* Center Transformation Arrows */}
            <div className="comparison-arrows" aria-hidden="true">
              <svg width="34" height="36" viewBox="0 0 34 36" fill="none">
                <defs>
                  <linearGradient id="probArrowGrad" x1="0" y1="0" x2="34" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#38f6ff" />
                    <stop offset="100%" stopColor="#c084fc" />
                  </linearGradient>
                </defs>
                <path
                  d="M4 7L14 18L4 29"
                  stroke="url(#probArrowGrad)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M17 7L27 18L17 29"
                  stroke="url(#probArrowGrad)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* After Column */}
            <div className="comparison-col">
              <div className="status-pill-badge status-pill-badge--after neon-flow-box flow-cyan">
                <CheckCircleIcon size={18} />
                <span>{afterTimeLabel}</span>
              </div>

              <div className="cpu-rows-box">
                {afterRows.map((row) => (
                  <CpuLoadRow key={`after-${row.cpu}`} row={row} chipTone="cyan" />
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Summary Pill */}
          <div className="comparison-footer-wrap">
            <span className="comparison-footer-diamond" aria-hidden="true" />
            <div className="comparison-footer-pill neon-flow-box flow-cyan">
              <ScaleIcon size={20} />
              <span>{footerText}</span>
              <button
                type="button"
                className="problem-rerun-btn"
                disabled={problem.status === 'running'}
                onClick={() => void runComparison()}
                title="Re-run real multi-worker Before vs After experiment"
              >
                {problem.status === 'running' ? 'Running…' : '↻ Re-run'}
              </button>
            </div>
            <span className="comparison-footer-diamond" aria-hidden="true" />
          </div>
        </div>

        {/* Right Honeycomb Hexagons (2 Top + 3 Bottom) */}
        <div className="objectives-honeycomb" aria-label="Core Objectives">
          <div className="honeycomb-row honeycomb-row--top">
            <HexCrystalCard
              className="obj-hex obj-hex--lg"
              tone="cyan"
              icon={<ScaleIcon size={32} />}
              title="Load Balancing"
              subtitle={
                isDone && problem.beforeImbalance !== null && problem.afterImbalance !== null
                  ? `Skew: ${problem.beforeImbalance.toFixed(2)}× → ${problem.afterImbalance.toFixed(2)}× across cores.`
                  : 'Distribute tasks evenly across cores.'
              }
            />
            <HexCrystalCard
              className="obj-hex obj-hex--lg"
              tone="violet"
              icon={<RocketIcon size={32} />}
              title="Speedup"
              subtitle={
                isDone && problem.speedup !== null && problem.seqMs !== null
                  ? `${problem.speedup.toFixed(2)}× faster vs ${Math.round(problem.seqMs)} ms sequential.`
                  : 'Achieve faster execution.'
              }
            />
          </div>

          <div className="honeycomb-row honeycomb-row--bottom">
            <HexCrystalCard
              className="obj-hex obj-hex--sm"
              tone="lime"
              icon={<GaugeIcon size={28} />}
              title="Efficiency"
              subtitle={
                isDone && problem.efficiency !== null
                  ? `${Math.round(problem.efficiency * 100)}% per-core parallel efficiency.`
                  : 'Maximize resource utilization.'
              }
            />
            <HexCrystalCard
              className="obj-hex obj-hex--sm"
              tone="blue"
              icon={<BoltIcon size={28} />}
              title="Low Overhead"
              subtitle={
                isDone && problem.overheadShare !== null
                  ? `${(problem.overheadShare * 100).toFixed(1)}% dispatch & sync overhead.`
                  : 'Minimize scheduling cost.'
              }
            />
            <HexCrystalCard
              className="obj-hex obj-hex--sm"
              tone="magenta"
              icon={<ChipSolidIcon size={28} />}
              title="Real Parallelism"
              subtitle={
                isDone
                  ? `${laneCount} Web Workers executed concurrently.`
                  : 'Execute tasks truly in parallel.'
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
};

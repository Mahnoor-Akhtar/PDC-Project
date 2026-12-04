import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildOverheadInsight,
  computeAmdahlSpeedup,
  computeEfficiency,
  computeKarpFlatt,
  computeMedianAndIqr,
  computeRunOverheadBreakdown,
  computeSpeedup,
  pickClosestToMedianRun,
} from '../engine/metrics';
import { runScheduled } from '../engine/runWorkload';
import { SCHEDULERS } from '../engine/schedulers';
import type {
  AlgorithmBenchmarkPoint,
  RunResult,
  ScalingPoint,
  SchedulerId,
} from '../engine/types';
import { calibrateUnitCosts, generateWorkload } from '../engine/workload';
import { useSystemStore } from '../store/useSystemStore';
import { BoltIcon, CpuBrandIcon, NavResultsIcon } from './Icons';
import { PrintReport } from './PrintReport';
import './ResultsView.css';

const ALGO_COLORS: Record<SchedulerId, { dot: string; gradient: string; glow: string; short: string }> = {
  fcfs: {
    dot: '#38f6ff',
    gradient: 'linear-gradient(180deg, #38bdf8, #1d4ed8)',
    glow: '#38bdf8',
    short: 'FCFS',
  },
  'round-robin': {
    dot: '#d946ef',
    gradient: 'linear-gradient(180deg, #a855f7, #6d28d9)',
    glow: '#a855f7',
    short: 'RR',
  },
  sjf: {
    dot: '#84ff2e',
    gradient: 'linear-gradient(180deg, #84ff2e, #16a34a)',
    glow: '#84ff2e',
    short: 'SJF',
  },
  'dynamic-queue': {
    dot: '#fb923c',
    gradient: 'linear-gradient(180deg, #fb923c, #c2410c)',
    glow: '#fb923c',
    short: 'Dyn. Q',
  },
  'work-stealing': {
    dot: '#facc15',
    gradient: 'linear-gradient(180deg, #38f6ff, #0891b2)',
    glow: '#38f6ff',
    short: 'WS',
  },
};

function buildWorkerSweep(maxWorkers: number): number[] {
  const n = Math.max(1, maxWorkers);
  if (n <= 8) {
    return Array.from({ length: n }, (_, i) => i + 1);
  }
  if (n <= 16) {
    const base = [1, 2, 4, 6, 8, 10, 12, 14, 16].filter((w) => w < n);
    base.push(n);
    return base;
  }
  const powers: number[] = [];
  let p = 1;
  while (p < n) {
    powers.push(p);
    p *= 2;
  }
  powers.push(n);
  return powers;
}

function csvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const KpiCornerCrystal: React.FC<{ tone: 'cyan' | 'magenta' | 'lime' }> = ({ tone }) => {
  const palette = {
    cyan: { light: '#e0faff', mid: '#38f6ff', dark: '#1d4ed8', edge: '#a5f3fc' },
    magenta: { light: '#fdf4ff', mid: '#e879f9', dark: '#6b21a8', edge: '#f5d0fe' },
    lime: { light: '#ecfccb', mid: '#84ff2e', dark: '#15803d', edge: '#d9f99d' },
  }[tone];

  return (
    <svg className="kpi-corner-crystal" viewBox="0 0 80 72" fill="none" aria-hidden="true">
      <polygon points="0,72 0,24 18,8 34,36 22,72" fill={palette.dark} />
      <polygon points="18,8 0,24 0,72 20,38" fill={palette.mid} opacity="0.78" />
      <polygon points="18,8 20,38 34,36" fill={palette.light} opacity="0.9" />
      <polygon points="18,72 30,28 48,18 56,48 40,72" fill={palette.mid} opacity="0.88" />
      <polygon points="48,18 30,28 42,46 56,48" fill={palette.light} opacity="0.72" />
      <polygon points="40,72 54,42 74,44 78,72" fill={palette.dark} opacity="0.85" />
      <polyline points="0,24 18,8 34,36" stroke={palette.edge} strokeWidth="1.2" />
      <polyline points="30,28 48,18 56,48" stroke={palette.light} strokeWidth="1.1" />
    </svg>
  );
};

export const ResultsView: React.FC = () => {
  const systemInfo = useSystemStore((s) => s.systemInfo);
  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const profile = useSystemStore((s) => s.profile);
  const arena = useSystemStore((s) => s.arena);
  const runs = useSystemStore((s) => s.runs);
  const benchmark = useSystemStore((s) => s.benchmark);
  const setBenchmarkState = useSystemStore((s) => s.setBenchmarkState);
  const setMsPerUnit = useSystemStore((s) => s.setMsPerUnit);

  const [insightsOpen, setInsightsOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [hoveredScalingIdx, setHoveredScalingIdx] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  const runBenchmarkSuite = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const workersTarget = Math.max(1, Number.isFinite(maxWorkers) && maxWorkers > 0 ? maxWorkers : 4);
    const taskCount = 400;
    const reps = 3;
    const sweepAlgo: SchedulerId = arena.winnerId ?? 'dynamic-queue';
    const workerPoints = buildWorkerSweep(workersTarget);

    try {
      if (typeof Worker === 'undefined') {
        throw new Error('Web Workers are not supported in this browser.');
      }
      setBenchmarkState({
        status: 'running',
        progressLabel: 'Calibrating unit cost...',
        workersUsed: workersTarget,
        taskCount,
        reps,
        error: null,
      });

      let unitCosts = useSystemStore.getState().msPerUnit;
      if (!unitCosts) {
        unitCosts = await calibrateUnitCosts(ac.signal);
        if (ac.signal.aborted) return;
        setMsPerUnit(unitCosts);
      }

      const workload = generateWorkload({
        count: taskCount,
        type: 'mixed',
        seed: 42477,
        msPerUnit: unitCosts,
        targetSingleThreadMs: 1450,
      });

      // Warm-up run (discarded)
      setBenchmarkState({ progressLabel: 'Warming up Web Workers...' });
      await runScheduled({
        tasks: workload.tasks.slice(0, 60),
        workerCount: workersTarget,
        scheduler: sweepAlgo,
        signal: ac.signal,
        snapshotIntervalMs: 250,
      });
      if (ac.signal.aborted) return;

      // 1. Worker Scaling Sweep (starting at N=1 so T_seq is measured first)
      const scalingPoints: ScalingPoint[] = [];
      let measuredSeqMs = 0;
      let lastUiUpdate = 0;

      for (let idx = 0; idx < workerPoints.length; idx++) {
        const w = workerPoints[idx];
        const times: number[] = [];
        const repRuns: RunResult[] = [];
        for (let r = 0; r < reps; r++) {
          if (ac.signal.aborted) return;
          const now = performance.now();
          if (now - lastUiUpdate >= 220 || r === 0) {
            lastUiUpdate = now;
            setBenchmarkState({
              progressLabel: `Scaling sweep N=${w} workers (rep ${r + 1}/${reps})`,
            });
          }
          const res = await runScheduled({
            tasks: workload.tasks,
            workerCount: w,
            scheduler: w === 1 ? 'sequential' : sweepAlgo,
            signal: ac.signal,
            snapshotIntervalMs: 250,
          });
          if (ac.signal.aborted) return;
          times.push(res.makespanMs);
          repRuns.push(res);
        }

        const { median, iqr } = computeMedianAndIqr(times);
        if (w === 1) {
          measuredSeqMs = median;
        }
        const speedup = w === 1 ? 1 : computeSpeedup(measuredSeqMs, median);
        const efficiency = w === 1 ? 1 : computeEfficiency(speedup, w);
        const repRun = pickClosestToMedianRun(repRuns, median);
        const overheadShare = repRun ? computeRunOverheadBreakdown(repRun).overheadShare : 0;

        scalingPoints.push({
          workers: w,
          medianMs: median,
          iqrMs: iqr,
          speedup,
          efficiency,
          overheadShare,
        });
      }

      // 2. Compare all 5 Scheduling Algorithms at maxWorkers (rotating order per repetition)
      const algoRuns = new Map<SchedulerId, RunResult[]>();
      for (const s of SCHEDULERS) algoRuns.set(s.id, []);

      for (let r = 0; r < reps; r++) {
        for (let offset = 0; offset < SCHEDULERS.length; offset++) {
          if (ac.signal.aborted) return;
          const sched = SCHEDULERS[(offset + r) % SCHEDULERS.length];
          const now = performance.now();
          if (now - lastUiUpdate >= 220 || offset === 0) {
            lastUiUpdate = now;
            setBenchmarkState({
              progressLabel: `Comparing ${sched.name} (${offset + 1}/${SCHEDULERS.length}, rep ${r + 1}/${reps})`,
            });
          }
          const res = await runScheduled({
            tasks: workload.tasks,
            workerCount: workersTarget,
            scheduler: sched.id,
            signal: ac.signal,
            snapshotIntervalMs: 250,
          });
          if (ac.signal.aborted) return;
          algoRuns.get(sched.id)?.push(res);
        }
      }

      const algoPoints: AlgorithmBenchmarkPoint[] = SCHEDULERS.map((sched) => {
        const list = algoRuns.get(sched.id) ?? [];
        const { median, iqr } = computeMedianAndIqr(list.map((x) => x.makespanMs));
        const speedup = computeSpeedup(measuredSeqMs, median);
        const efficiency = computeEfficiency(speedup, workersTarget);
        const repRun = pickClosestToMedianRun(list, median);
        const breakdown = repRun ? computeRunOverheadBreakdown(repRun) : null;
        return {
          id: sched.id,
          name: sched.name,
          medianMs: median,
          iqrMs: iqr,
          speedup,
          efficiency,
          checksum: repRun?.checksum ?? list[0]?.checksum ?? 0,
          usefulComputePct: breakdown?.usefulComputePct,
          idleImbalancePct: breakdown?.idleImbalancePct,
          messagingSchedulingPct: breakdown?.messagingSchedulingPct,
          avgDispatchLatencyMs: repRun?.avgDispatchLatencyMs,
          avgReturnLatencyMs: repRun?.avgReturnLatencyMs,
          schedulerDecisionMs: repRun?.schedulerDecisionMs,
        };
      });

      const bestAlgo = [...algoPoints].sort((a, b) => a.medianMs - b.medianMs)[0] ?? null;
      const serialFraction =
        bestAlgo ? computeKarpFlatt(bestAlgo.speedup, workersTarget) : null;
      const estimatedP =
        serialFraction !== null ? Math.max(0, Math.min(1, 1 - serialFraction)) : null;

      const prevHistory = useSystemStore.getState().benchmark.history;
      const nextHistory = bestAlgo
        ? [
            ...prevHistory,
            {
              ts: Date.now(),
              speedup: bestAlgo.speedup,
              efficiency: bestAlgo.efficiency,
              timeMs: bestAlgo.medianMs,
            },
          ].slice(-12)
        : prevHistory;

      setBenchmarkState({
        status: 'done',
        progressLabel: '',
        scaling: scalingPoints,
        algorithms: algoPoints,
        seqMs: measuredSeqMs,
        bestAlgorithmId: bestAlgo?.id ?? null,
        bestAlgorithmName: bestAlgo?.name ?? null,
        bestSpeedup: bestAlgo?.speedup ?? null,
        bestEfficiency: bestAlgo?.efficiency ?? null,
        bestTimeMs: bestAlgo?.medianMs ?? null,
        karpFlattSerialFraction: serialFraction,
        estimatedParallelFraction: estimatedP,
        workersUsed: workersTarget,
        taskCount,
        reps,
        history: nextHistory,
        ts: Date.now(),
        error: null,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (ac.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Benchmark failed.';
      setBenchmarkState({ status: 'error', progressLabel: '', error: msg });
    } finally {
      runningRef.current = false;
    }
  }, [arena.winnerId, maxWorkers, setBenchmarkState, setMsPerUnit]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden' && runningRef.current) {
        abortRef.current?.abort();
        runningRef.current = false;
        const hasPrev = useSystemStore.getState().benchmark.algorithms.length > 0;
        setBenchmarkState({
          status: hasPrev ? 'done' : 'idle',
          progressLabel: 'Paused/cancelled when hidden',
        });
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      abortRef.current?.abort();
      if (runningRef.current) {
        runningRef.current = false;
        const hasPrev = useSystemStore.getState().benchmark.algorithms.length > 0;
        setBenchmarkState({
          status: hasPrev ? 'done' : 'idle',
          progressLabel: '',
        });
      }
    };
  }, [setBenchmarkState]);

  const isRunning = benchmark.status === 'running';
  const hasData = benchmark.status === 'done' && benchmark.algorithms.length > 0;
  const hasOverheadData =
    hasData &&
    benchmark.algorithms.every(
      (a) =>
        typeof a.usefulComputePct === 'number' &&
        typeof a.idleImbalancePct === 'number' &&
        typeof a.messagingSchedulingPct === 'number'
    ) &&
    benchmark.scaling.length > 0 &&
    benchmark.scaling.every((s) => typeof s.overheadShare === 'number');

  const overheadInsight = useMemo(
    () => (hasOverheadData ? buildOverheadInsight(benchmark.scaling, benchmark.algorithms) : null),
    [benchmark.algorithms, benchmark.scaling, hasOverheadData]
  );

  const handleExportCsv = () => {
    const lines: string[] = [];
    lines.push(['PDSLB Analytics Export', new Date().toISOString()].map(csvCell).join(','));
    lines.push(['Profile Name', profile.name || 'N/A', 'Roll No', profile.rollNo || 'N/A', 'Group', profile.group || 'N/A'].map(csvCell).join(','));
    lines.push([
      'Logical Cores',
      systemInfo?.logicalCores ?? maxWorkers,
      'Device Memory (GB)',
      systemInfo?.deviceMemoryGB ?? 'N/A',
      'Platform',
      systemInfo?.platform ?? 'N/A',
      'Browser',
      systemInfo?.browser ?? 'N/A',
      'Timer Resolution (ms)',
      systemInfo?.timerResolutionMs ?? 'N/A',
    ].map(csvCell).join(','));
    lines.push('');

    if (benchmark.algorithms.length > 0) {
      lines.push('Algorithm Comparison');
      lines.push([
        'Algorithm',
        'Workers',
        'Tasks',
        'Sequential Baseline (ms)',
        'Parallel Median (ms)',
        'IQR (ms)',
        'Speedup',
        'Efficiency (%)',
        'Useful Compute (%)',
        'Idle/Imbalance (%)',
        'Messaging+Scheduling (%)',
        'Avg Dispatch Latency (ms)',
        'Avg Return Latency (ms)',
        'Scheduler Decision (ms)',
        'Checksum',
      ].map(csvCell).join(','));
      for (const a of benchmark.algorithms) {
        lines.push([
          a.name,
          benchmark.workersUsed,
          benchmark.taskCount,
          benchmark.seqMs ? benchmark.seqMs.toFixed(2) : '',
          a.medianMs.toFixed(2),
          a.iqrMs.toFixed(2),
          `${a.speedup.toFixed(3)}x`,
          `${(a.efficiency * 100).toFixed(1)}%`,
          typeof a.usefulComputePct === 'number' ? `${a.usefulComputePct.toFixed(1)}%` : '',
          typeof a.idleImbalancePct === 'number' ? `${a.idleImbalancePct.toFixed(1)}%` : '',
          typeof a.messagingSchedulingPct === 'number' ? `${a.messagingSchedulingPct.toFixed(1)}%` : '',
          typeof a.avgDispatchLatencyMs === 'number' ? a.avgDispatchLatencyMs.toFixed(3) : '',
          typeof a.avgReturnLatencyMs === 'number' ? a.avgReturnLatencyMs.toFixed(3) : '',
          typeof a.schedulerDecisionMs === 'number' ? a.schedulerDecisionMs.toFixed(3) : '',
          `0x${a.checksum.toString(16)}`,
        ].map(csvCell).join(','));
      }
      lines.push('');
    }

    if (benchmark.scaling.length > 0) {
      lines.push('Worker Scaling Sweep');
      lines.push(['Workers', 'Median (ms)', 'IQR (ms)', 'Speedup', 'Efficiency (%)', 'Overhead Share (%)'].map(csvCell).join(','));
      for (const s of benchmark.scaling) {
        lines.push([
          s.workers,
          s.medianMs.toFixed(2),
          s.iqrMs.toFixed(2),
          `${s.speedup.toFixed(3)}x`,
          `${(s.efficiency * 100).toFixed(1)}%`,
          typeof s.overheadShare === 'number' ? `${(s.overheadShare * 100).toFixed(1)}%` : '',
        ].map(csvCell).join(','));
      }
      if (overheadInsight) {
        lines.push(['Overhead Insight', overheadInsight].map(csvCell).join(','));
      }
      lines.push('');
    }

    if (runs.length > 0) {
      lines.push('Simulator Run History');
      lines.push(['Timestamp', 'Algorithm', 'Workload Type', 'Tasks', 'Workers', 'Makespan (ms)', 'Seq (ms)', 'Speedup', 'Efficiency (%)', 'Imbalance', 'Steals'].map(csvCell).join(','));
      for (const r of runs) {
        lines.push([
          new Date(r.ts).toISOString(),
          r.algorithmName,
          r.workloadType,
          r.taskCount,
          r.workers,
          r.makespanMs.toFixed(2),
          r.seqMs !== null ? r.seqMs.toFixed(2) : '',
          r.speedup !== null ? `${r.speedup.toFixed(3)}x` : '',
          r.efficiency !== null ? `${(r.efficiency * 100).toFixed(1)}%` : '',
          r.imbalanceRatio.toFixed(2),
          r.steals,
        ].map(csvCell).join(','));
      }
    }

    // UTF-8 BOM + RFC-4180 CSV
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pdslb-benchmark-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Chart calculations (SVG viewBox 250 x 135)
  const scalingChart = useMemo(() => {
    const pts = benchmark.scaling;
    if (pts.length === 0) return null;
    const minX = 34;
    const maxX = 232;
    const minY = 18;
    const maxY = 108;
    const maxW = Math.max(2, pts[pts.length - 1].workers);
    const maxSpeedupY = Math.max(
      maxW,
      ...pts.map((p) => p.speedup),
      2
    );

    const toX = (w: number) =>
      pts.length === 1
        ? minX
        : minX + ((w - 1) / Math.max(1, maxW - 1)) * (maxX - minX);
    const toSpeedupY = (s: number) =>
      maxY - (Math.min(maxSpeedupY, Math.max(0, s)) / maxSpeedupY) * (maxY - minY);
    const toEffY = (effPct: number) =>
      maxY - (Math.min(110, Math.max(0, effPct)) / 110) * (maxY - minY);

    const actualCoords = pts.map((p) => ({
      x: toX(p.workers),
      y: toSpeedupY(p.speedup),
      idealY: toSpeedupY(p.workers),
      effY: toEffY(p.efficiency * 100),
      point: p,
    }));

    const actualPath = actualCoords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const idealPath = actualCoords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.idealY.toFixed(1)}`)
      .join(' ');
    const effPath = actualCoords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.effY.toFixed(1)}`)
      .join(' ');

    const yTicksSpeedup = [1, 0.75, 0.5, 0.25, 0].map((f) => ({
      label: `${(maxSpeedupY * f).toFixed(maxSpeedupY >= 8 ? 0 : 1)}x`,
      y: maxY - f * (maxY - minY),
    }));

    return { actualCoords, actualPath, idealPath, effPath, yTicksSpeedup, maxW };
  }, [benchmark.scaling]);

  const compareMaxMs = useMemo(() => {
    if (benchmark.algorithms.length === 0) return 1000;
    const maxVal = Math.max(...benchmark.algorithms.map((a) => a.medianMs));
    return Math.max(100, Math.ceil((maxVal * 1.15) / 100) * 100);
  }, [benchmark.algorithms]);

  const amdahlChart = useMemo(() => {
    const N = Math.max(2, benchmark.workersUsed || maxWorkers);
    const pValues = [0.0, 0.2, 0.4, 0.6, 0.8, 0.9, 1.0];
    const minX = 38;
    const maxX = 232;
    const minY = 18;
    const maxY = 108;
    const maxS = Math.max(N, 2);

    const toX = (p: number) => minX + p * (maxX - minX);
    const toY = (s: number) => maxY - (Math.min(maxS, s) / maxS) * (maxY - minY);

    const coords = pValues.map((p) => {
      const s = computeAmdahlSpeedup(p, N);
      return { p, s, x: toX(p), y: toY(s) };
    });
    const path = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const measuredP = benchmark.estimatedParallelFraction;
    const measuredMarker =
      measuredP !== null && benchmark.bestSpeedup !== null
        ? {
            x: toX(measuredP),
            y: toY(benchmark.bestSpeedup),
            p: measuredP,
            s: benchmark.bestSpeedup,
          }
        : null;

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((f) => ({
      label: `${(maxS * f).toFixed(maxS >= 8 ? 0 : 1)}`,
      y: maxY - f * (maxY - minY),
    }));

    return { coords, path, measuredMarker, yTicks, N };
  }, [benchmark.bestSpeedup, benchmark.estimatedParallelFraction, benchmark.workersUsed, maxWorkers]);

  const historyBars = useMemo(() => {
    const items = benchmark.history.slice(-5);
    if (items.length === 0) return null;
    const maxSp = Math.max(1, ...items.map((h) => h.speedup));
    return items.map((h) => Math.max(8, Math.round((h.speedup / maxSp) * 34)));
  }, [benchmark.history]);

  // Overhead Share vs Worker Count SVG chart (viewBox 260 x 135)
  const overheadCurveChart = useMemo(() => {
    if (!hasOverheadData) return null;
    const pts = [...benchmark.scaling].sort((a, b) => a.workers - b.workers);
    const minX = 36;
    const maxX = 242;
    const minY = 18;
    const maxY = 104;
    const maxW = Math.max(2, pts[pts.length - 1].workers);
    const maxPct = Math.max(20, ...pts.map((p) => (p.overheadShare ?? 0) * 100));
    const ceilPct = Math.min(100, Math.max(20, Math.ceil((maxPct * 1.18) / 10) * 10));

    const toX = (w: number) =>
      pts.length === 1
        ? minX
        : minX + ((w - 1) / Math.max(1, maxW - 1)) * (maxX - minX);
    const toY = (pct: number) =>
      maxY - (Math.min(ceilPct, Math.max(0, pct)) / ceilPct) * (maxY - minY);

    const coords = pts.map((p) => {
      const pct = (p.overheadShare ?? 0) * 100;
      return {
        workers: p.workers,
        pct,
        x: toX(p.workers),
        y: toY(pct),
      };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      coords.length > 1
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)} ${maxY} L${coords[0].x.toFixed(1)} ${maxY} Z`
        : '';

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((f) => ({
      label: `${Math.round(ceilPct * f)}%`,
      y: maxY - f * (maxY - minY),
    }));

    return { coords, linePath, areaPath, yTicks, minX, maxX, minY, maxY };
  }, [benchmark.scaling, hasOverheadData]);

  return (
    <section className="results-screen" aria-label="Analytics Dashboard and Results">
      {/* Top Sub-Header Strip */}
      <div className="results-header">
        <div className="results-badge neon-flow-box flow-cyan results-badge--left">
          <CpuBrandIcon size={28} />
          <div>
            <strong>PDSLB</strong>
            <span>
              {profile.group ? `${profile.group} · ` : ''}
              {maxWorkers} Cores
            </span>
          </div>
        </div>

        <h1 className="results-title">
          Analytics <span className="results-title-accent">Dashboard</span>
        </h1>

        <div className="results-header-actions">
          <button
            type="button"
            disabled={isRunning}
            className="results-run-btn neon-flow-box flow-cyan"
            onClick={() => void runBenchmarkSuite()}
          >
            <span>&#9654;</span>
            <span>{isRunning ? benchmark.progressLabel || 'Running...' : 'Run Benchmark'}</span>
          </button>

          <button
            type="button"
            className="results-badge neon-flow-box flow-cyan results-badge--right results-insights-btn"
            onClick={() => setInsightsOpen(true)}
          >
            <NavResultsIcon size={20} className="results-cyan-icon" />
            <span>Parallel Computing Insights</span>
          </button>
        </div>
      </div>

      {/* Empty State / Progress Banner when idle or running without data */}
      {!hasData && (
        <div className="results-empty-banner neon-border-card flow-cyan">
          {isRunning ? (
            <>
              <strong>Measuring Real Multi-Worker Benchmark...</strong>
              <span>{benchmark.progressLabel}</span>
            </>
          ) : benchmark.status === 'error' ? (
            <>
              <strong>Benchmark Error: {benchmark.error}</strong>
              <button
                type="button"
                className="results-empty-cta neon-flow-box flow-cyan"
                onClick={() => void runBenchmarkSuite()}
              >
                Retry Benchmark
              </button>
            </>
          ) : (
            <>
              <div>
                <strong>No benchmark run yet</strong>
                <p>
                  Run a seeded {400}-task sweep (1..{maxWorkers} workers, 3 reps each) &amp; 5-algorithm comparison to populate verified Speedup, Efficiency, and Amdahl telemetry.
                </p>
              </div>
              <button
                type="button"
                className="results-empty-cta neon-flow-box flow-cyan"
                onClick={() => void runBenchmarkSuite()}
              >
                &#9654; Run Benchmark
              </button>
            </>
          )}
        </div>
      )}

      {/* Top 3 KPI Banners */}
      <div className="results-kpi-row">
        <div className="results-kpi-card neon-flow-box flow-cyan results-kpi-card--cyan">
          <KpiCornerCrystal tone="cyan" />
          <BoltIcon size={34} />
          <div className="results-kpi-copy">
            <span>Speedup</span>
            <strong>
              {hasData && benchmark.bestSpeedup !== null ? `${benchmark.bestSpeedup.toFixed(2)}x` : '--'}
            </strong>
          </div>
          <svg className="results-kpi-mini" viewBox="0 0 66 44" fill="none" aria-hidden="true">
            {(historyBars ?? [10, 16, 22, 28, 34]).map((h, i) => (
              <rect
                key={i}
                x={4 + i * 11}
                y={42 - h}
                width="7"
                height={h}
                rx="1.5"
                fill={i >= 3 ? '#38f6ff' : '#38bdf8'}
                opacity={hasData ? 0.55 + i * 0.1 : 0.25}
              />
            ))}
          </svg>
        </div>

        <div className="results-kpi-card neon-flow-box flow-magenta results-kpi-card--magenta">
          <KpiCornerCrystal tone="magenta" />
          <svg width="34" height="34" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="12" stroke="#f43fff" strokeWidth="2.4" />
            <circle cx="16" cy="16" r="7" stroke="#e879f9" strokeWidth="2.2" />
            <circle cx="16" cy="16" r="2.5" fill="#f43fff" />
            <path d="M16 16L27 5" stroke="#f5d0fe" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <div className="results-kpi-copy">
            <span>Efficiency</span>
            <strong>
              {hasData && benchmark.bestEfficiency !== null
                ? `${Math.round(benchmark.bestEfficiency * 100)}%`
                : '--'}
            </strong>
          </div>
          <svg className="results-kpi-mini" viewBox="0 0 74 44" fill="none" aria-hidden="true">
            <path
              d="M2 38C14 34 22 18 34 22C46 26 56 16 70 8V42H2V38Z"
              fill={hasData ? 'rgba(217, 70, 239, 0.35)' : 'rgba(217, 70, 239, 0.12)'}
            />
            <path
              d="M2 38C14 34 22 18 34 22C46 26 56 16 70 8"
              stroke="#f43fff"
              strokeOpacity={hasData ? 1 : 0.35}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="results-kpi-card neon-flow-box flow-lime results-kpi-card--lime">
          <KpiCornerCrystal tone="lime" />
          <svg width="34" height="34" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <circle cx="16" cy="17" r="10.5" stroke="#84ff2e" strokeWidth="2.4" />
            <path d="M13 4h6M16 17v-5.5M16 17l4 2.5" stroke="#bef264" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <div className="results-kpi-copy">
            <span>Best Parallel Time</span>
            <strong>
              {hasData && benchmark.bestTimeMs !== null ? `${Math.round(benchmark.bestTimeMs)} ms` : '--'}
            </strong>
          </div>
          <svg className="results-kpi-mini" viewBox="0 0 66 44" fill="none" aria-hidden="true">
            {(historyBars ?? [8, 14, 20, 27, 34]).map((h, i) => (
              <rect
                key={i}
                x={4 + i * 11}
                y={42 - h}
                width="7"
                height={h}
                rx="1.5"
                fill={i >= 3 ? '#bef264' : '#4ade80'}
                opacity={hasData ? 0.5 + i * 0.1 : 0.25}
              />
            ))}
          </svg>
        </div>
      </div>

      {/* Middle 4-Chart Grid */}
      <div className="results-charts-grid">
        {/* 1. Workers vs Speedup */}
        <article className="neon-border-card flow-cyan results-chart-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#128200;</span>
            <h2>Workers vs Speedup</h2>
          </div>
          <div className="chart-legend-inline">
            <span><i className="dot-cyan" /> Actual</span>
            <span>-- Ideal</span>
          </div>
          {scalingChart ? (
            <svg className="results-chart-svg" viewBox="0 0 250 135" aria-label="Workers vs Speedup Chart">
              {[20, 42, 64, 86, 108].map((y) => (
                <line key={y} x1="34" y1={y} x2="234" y2={y} stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
              ))}
              <line x1="34" y1="15" x2="34" y2="108" stroke="rgba(148,163,184,0.3)" />
              <line x1="34" y1="108" x2="234" y2="108" stroke="rgba(148,163,184,0.3)" />
              {scalingChart.yTicksSpeedup.map((t, i) => (
                <text key={i} x="29" y={t.y + 3} textAnchor="end" fill="#94a3b8" fontSize="8">
                  {t.label}
                </text>
              ))}
              {scalingChart.actualCoords.map((c) => (
                <text key={c.point.workers} x={c.x} y="120" textAnchor="middle" fill="#94a3b8" fontSize="8">
                  {c.point.workers}
                </text>
              ))}
              <text x="134" y="132" textAnchor="middle" fill="#cbd5e1" fontSize="8.5">Workers</text>
              <path d={scalingChart.idealPath} fill="none" stroke="#e2e8f0" strokeWidth="1.4" strokeDasharray="5 4" />
              <path
                d={scalingChart.actualPath}
                fill="none"
                stroke="#38f6ff"
                strokeWidth="2.6"
                style={{ filter: 'drop-shadow(0 0 6px #38f6ff)' }}
              />
              {scalingChart.actualCoords.map((c, idx) => (
                <circle
                  key={c.point.workers}
                  cx={c.x}
                  cy={c.y}
                  r={hoveredScalingIdx === idx ? '5' : '3.4'}
                  fill="#a5f3fc"
                  stroke="#0891b2"
                  strokeWidth="1"
                  onMouseEnter={() => setHoveredScalingIdx(idx)}
                  onMouseLeave={() => setHoveredScalingIdx(null)}
                >
                  <title>{`${c.point.workers} workers · Speedup: ${c.point.speedup.toFixed(2)}× · Median: ${Math.round(c.point.medianMs)}ms (±${Math.round(c.point.iqrMs)} IQR)`}</title>
                </circle>
              ))}
            </svg>
          ) : (
            <div className="chart-empty-placeholder">Awaiting benchmark sweep</div>
          )}
        </article>

        {/* 2. Efficiency Curve */}
        <article className="neon-border-card flow-magenta results-chart-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#9641;</span>
            <h2>Efficiency Curve</h2>
          </div>
          {scalingChart ? (
            <svg className="results-chart-svg" viewBox="0 0 250 135" aria-label="Efficiency Curve Chart">
              {[20, 42, 64, 86, 108].map((y) => (
                <line key={y} x1="36" y1={y} x2="234" y2={y} stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
              ))}
              <line x1="36" y1="15" x2="36" y2="108" stroke="rgba(148,163,184,0.3)" />
              <line x1="36" y1="108" x2="234" y2="108" stroke="rgba(148,163,184,0.3)" />
              {['100%', '75%', '50%', '25%', '0%'].map((lbl, idx) => (
                <text key={lbl} x="31" y={24 + idx * 21} textAnchor="end" fill="#94a3b8" fontSize="8">
                  {lbl}
                </text>
              ))}
              {scalingChart.actualCoords.map((c) => (
                <text key={c.point.workers} x={c.x} y="120" textAnchor="middle" fill="#94a3b8" fontSize="8">
                  {c.point.workers}
                </text>
              ))}
              <text x="135" y="132" textAnchor="middle" fill="#cbd5e1" fontSize="8.5">Workers</text>
              <path
                d={scalingChart.effPath}
                fill="none"
                stroke="#f43fff"
                strokeWidth="2.6"
                style={{ filter: 'drop-shadow(0 0 6px #f43fff)' }}
              />
              {scalingChart.actualCoords.map((c) => (
                <circle
                  key={c.point.workers}
                  cx={c.x}
                  cy={c.effY}
                  r="3.4"
                  fill="#f5d0fe"
                  stroke="#a21caf"
                  strokeWidth="1"
                >
                  <title>{`${c.point.workers} workers · Efficiency: ${(c.point.efficiency * 100).toFixed(1)}%`}</title>
                </circle>
              ))}
            </svg>
          ) : (
            <div className="chart-empty-placeholder">Awaiting benchmark sweep</div>
          )}
        </article>

        {/* 3. Algorithm Comparison */}
        <article className="neon-border-card flow-violet results-chart-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#127942;</span>
            <h2>Algorithm Comparison</h2>
          </div>
          {hasData ? (
            <div className="compare-bars-wrap">
              <div className="compare-y-axis">
                <span>{compareMaxMs}</span>
                <span>{Math.round(compareMaxMs * 0.75)}</span>
                <span>{Math.round(compareMaxMs * 0.5)}</span>
                <span>{Math.round(compareMaxMs * 0.25)}</span>
                <span>0</span>
              </div>
              <div className="compare-bars-plot">
                {benchmark.algorithms.map((algo) => {
                  const cfg = ALGO_COLORS[algo.id];
                  const val = Math.round(algo.medianMs);
                  const heightPct = Math.min(100, Math.max(6, (algo.medianMs / compareMaxMs) * 100));
                  return (
                    <div
                      key={algo.id}
                      className="compare-bar-col"
                      title={`${algo.name}: ${algo.medianMs.toFixed(1)} ms (±${algo.iqrMs.toFixed(1)} IQR)`}
                    >
                      <div className="compare-bar-track">
                        <span className="compare-bar-val">{val}</span>
                        <div
                          className="compare-bar-fill"
                          style={{
                            height: `${heightPct}%`,
                            background: cfg.gradient,
                            boxShadow: `0 0 12px ${cfg.glow}`,
                          }}
                        />
                      </div>
                      <span className="compare-bar-lbl">{cfg.short}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="chart-empty-placeholder">Awaiting algorithm comparison</div>
          )}
        </article>

        {/* 4. Amdahl's Law */}
        <article className="neon-border-card flow-lime results-chart-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&infin;</span>
            <h2>Amdahl&apos;s Law (N={amdahlChart.N})</h2>
          </div>
          <svg className="results-chart-svg" viewBox="0 0 250 135" aria-label="Amdahl's Law Chart">
            {[20, 42, 64, 86, 108].map((y) => (
              <line key={y} x1="34" y1={y} x2="234" y2={y} stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
            ))}
            <line x1="34" y1="15" x2="34" y2="108" stroke="rgba(148,163,184,0.3)" />
            <line x1="34" y1="108" x2="234" y2="108" stroke="rgba(148,163,184,0.3)" />
            {amdahlChart.yTicks.map((t, idx) => (
              <text key={idx} x="29" y={t.y + 3} textAnchor="end" fill="#94a3b8" fontSize="8">
                {t.label}
              </text>
            ))}
            {['0.0', '0.2', '0.4', '0.6', '0.8', '1.0'].map((lbl, idx) => (
              <text key={lbl} x={38 + idx * 38.8} y="120" textAnchor="middle" fill="#94a3b8" fontSize="8">
                {lbl}
              </text>
            ))}
            <text x="136" y="132" textAnchor="middle" fill="#cbd5e1" fontSize="8.5">Parallel Fraction (P)</text>
            <path
              d={amdahlChart.path}
              fill="none"
              stroke="#84ff2e"
              strokeWidth="2.6"
              style={{ filter: 'drop-shadow(0 0 6px #84ff2e)' }}
            />
            {amdahlChart.coords.map((c, idx) => (
              <circle key={idx} cx={c.x} cy={c.y} r="3" fill="#d9f99d" stroke="#3f6212" strokeWidth="1">
                <title>{`P=${c.p.toFixed(1)} -> Max Speedup ${c.s.toFixed(2)}×`}</title>
              </circle>
            ))}
            {amdahlChart.measuredMarker && (
              <circle
                cx={amdahlChart.measuredMarker.x}
                cy={amdahlChart.measuredMarker.y}
                r="5.2"
                fill="#38f6ff"
                stroke="#ffffff"
                strokeWidth="1.5"
              >
                <title>{`Measured Karp-Flatt P=${amdahlChart.measuredMarker.p.toFixed(2)} (${amdahlChart.measuredMarker.s.toFixed(2)}×)`}</title>
              </circle>
            )}
          </svg>
        </article>
      </div>

      {/* Bottom 3-Part Row: Summary Table + Export Buttons + Conclusion */}
      <div className="results-bottom-grid">
        <div className="neon-border-card flow-cyan results-table-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#9776;</span>
            <h2>Results Summary</h2>
          </div>

          <div className="results-table-wrap">
            {hasData ? (
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Algorithm</th>
                    <th>Seq Time (ms)</th>
                    <th>Parallel (ms)</th>
                    <th>Speedup</th>
                    <th>Efficiency</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.algorithms.map((row) => {
                    const isBest = benchmark.bestAlgorithmId === row.id;
                    const cfg = ALGO_COLORS[row.id];
                    return (
                      <tr key={row.id} className={isBest ? 'is-best-row' : ''}>
                        <td className="row-algo-cell">
                          {isBest ? (
                            <span className="row-star" aria-hidden="true">&#9733;</span>
                          ) : (
                            <span className="row-dot" style={{ backgroundColor: cfg.dot }} />
                          )}
                          <span>{row.name}</span>
                        </td>
                        <td>{benchmark.seqMs !== null ? Math.round(benchmark.seqMs) : '--'}</td>
                        <td>{Math.round(row.medianMs)}</td>
                        <td>{row.speedup.toFixed(2)}x</td>
                        <td>{(row.efficiency * 100).toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="chart-empty-placeholder">
                Run Benchmark or run simulations in Simulator/Arena to view measured results.
              </div>
            )}
          </div>
        </div>

        <div className="results-export-col">
          <button
            type="button"
            disabled={!hasData && runs.length === 0}
            className="export-btn neon-flow-box flow-cyan export-btn--csv"
            onClick={handleExportCsv}
          >
            <span aria-hidden="true">&#11015;</span>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            className="export-btn neon-flow-box flow-magenta export-btn--pdf"
            onClick={() => window.print()}
          >
            <span aria-hidden="true">&#128424;</span>
            <span>Print PDF</span>
          </button>
          <button
            type="button"
            className="export-btn-preview"
            onClick={() => setPdfPreviewOpen(true)}
          >
            <span aria-hidden="true">&#128065;</span>
            <span>Preview PDF Report</span>
          </button>
        </div>

        <aside className="neon-border-card flow-violet results-conclusion-card">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#128161;</span>
            <h2>Conclusion &amp; Limitations</h2>
          </div>
          <p className="conclusion-text">
            {hasData && benchmark.bestAlgorithmName && benchmark.bestSpeedup !== null && benchmark.bestEfficiency !== null ? (
              <>
                <strong>{benchmark.bestAlgorithmName}</strong> led at{' '}
                <strong>{benchmark.bestSpeedup.toFixed(2)}&times;</strong> speedup and{' '}
                <strong>{(benchmark.bestEfficiency * 100).toFixed(1)}%</strong> efficiency on{' '}
                {benchmark.workersUsed} workers ({benchmark.taskCount} tasks,{' '}
                {benchmark.estimatedParallelFraction !== null
                  ? `P\u2248${benchmark.estimatedParallelFraction.toFixed(2)}`
                  : 'measured baseline'}
                ). Web Worker <code>postMessage</code> serialization and OS thermal throttling limit sub-millisecond gains.
              </>
            ) : (
              <>
                Run Benchmark to measure real single-worker vs multi-worker speedup across all 5 scheduling algorithms and estimate the system&apos;s Karp-Flatt parallel fraction.
              </>
            )}
          </p>
        </aside>
      </div>

      {/* Overhead Breakdown Panel */}
      <article className="neon-border-card flow-cyan results-overhead-panel" aria-label="Overhead Breakdown">
        <div className="overhead-panel-head">
          <div className="chart-card-head">
            <span className="chart-head-icon chart-head-icon--cyan">&#9881;</span>
            <h2>Overhead Breakdown</h2>
          </div>
          {hasOverheadData && (
            <div className="overhead-legend" aria-label="Capacity partition legend">
              <span><i className="ov-swatch ov-swatch--compute" /> Useful Compute</span>
              <span><i className="ov-swatch ov-swatch--idle" /> Idle / Imbalance</span>
              <span><i className="ov-swatch ov-swatch--msg" /> Messaging + Scheduling</span>
            </div>
          )}
        </div>

        {hasOverheadData && overheadCurveChart ? (
          <>
            <div className="overhead-panel-grid">
              {/* 1. Stacked Bar per Algorithm at Max Workers */}
              <div className="overhead-bars-card">
                <h3>Core Capacity at {benchmark.workersUsed} Workers (100% = Makespan &times; Workers)</h3>
                <div className="overhead-stacked-list">
                  {benchmark.algorithms.map((algo) => {
                    const computePct = algo.usefulComputePct ?? 0;
                    const idlePct = algo.idleImbalancePct ?? 0;
                    const msgPct = algo.messagingSchedulingPct ?? 0;
                    return (
                      <div key={algo.id} className="overhead-bar-row">
                        <span className="overhead-bar-name">{algo.name}</span>
                        <div
                          className="overhead-bar-track"
                          title={`${algo.name}: Compute ${computePct.toFixed(1)}% · Idle/Imbalance ${idlePct.toFixed(1)}% · Messaging+Scheduling ${msgPct.toFixed(1)}%`}
                        >
                          <div
                            className="overhead-seg overhead-seg--compute"
                            style={{ width: `${computePct}%` }}
                          />
                          <div
                            className="overhead-seg overhead-seg--idle"
                            style={{ width: `${idlePct}%` }}
                          />
                          <div
                            className="overhead-seg overhead-seg--msg"
                            style={{ width: `${msgPct}%` }}
                          />
                        </div>
                        <span className="overhead-bar-values">
                          <strong>{computePct.toFixed(1)}%</strong> / {idlePct.toFixed(1)}% / {msgPct.toFixed(1)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Overhead Share vs Worker Count Line Chart */}
              <div className="overhead-curve-card">
                <h3>Overhead Share vs. Worker Count</h3>
                <svg className="results-chart-svg overhead-curve-svg" viewBox="0 0 260 132" aria-label="Overhead Share vs Worker Count Chart">
                  <defs>
                    <linearGradient id="overheadAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fb923c" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#fb923c" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {overheadCurveChart.yTicks.map((t, idx) => (
                    <g key={idx}>
                      <line
                        x1={overheadCurveChart.minX}
                        y1={t.y}
                        x2={overheadCurveChart.maxX}
                        y2={t.y}
                        stroke="rgba(148,163,184,0.14)"
                        strokeWidth="1"
                      />
                      <text x={overheadCurveChart.minX - 5} y={t.y + 3} textAnchor="end" fill="#94a3b8" fontSize="8">
                        {t.label}
                      </text>
                    </g>
                  ))}
                  <line
                    x1={overheadCurveChart.minX}
                    y1="14"
                    x2={overheadCurveChart.minX}
                    y2={overheadCurveChart.maxY}
                    stroke="rgba(148,163,184,0.3)"
                  />
                  <line
                    x1={overheadCurveChart.minX}
                    y1={overheadCurveChart.maxY}
                    x2={overheadCurveChart.maxX}
                    y2={overheadCurveChart.maxY}
                    stroke="rgba(148,163,184,0.3)"
                  />
                  {overheadCurveChart.coords.map((c) => (
                    <text key={c.workers} x={c.x} y="116" textAnchor="middle" fill="#94a3b8" fontSize="8">
                      {c.workers}
                    </text>
                  ))}
                  <text x="139" y="128" textAnchor="middle" fill="#cbd5e1" fontSize="8.5">
                    Workers
                  </text>
                  {overheadCurveChart.areaPath && (
                    <path d={overheadCurveChart.areaPath} fill="url(#overheadAreaGrad)" />
                  )}
                  <path
                    d={overheadCurveChart.linePath}
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="2.4"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(251, 146, 60, 0.7))' }}
                  />
                  {overheadCurveChart.coords.map((c, idx) => (
                    <g key={c.workers}>
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r="3.4"
                        fill="#fed7aa"
                        stroke="#ea580c"
                        strokeWidth="1.1"
                      >
                        <title>{`${c.workers} ${c.workers === 1 ? 'worker' : 'workers'} · Overhead Share: ${c.pct.toFixed(1)}%`}</title>
                      </circle>
                      {(idx === 0 || idx === overheadCurveChart.coords.length - 1) && (
                        <text
                          x={c.x}
                          y={Math.max(12, c.y - 7)}
                          textAnchor="middle"
                          fill="#fdba74"
                          fontSize="7.8"
                          fontWeight="700"
                        >
                          {c.pct.toFixed(1)}%
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
              </div>
            </div>

            {/* 3. Generated 1-Sentence Insight */}
            {overheadInsight && <p className="overhead-insight-text">{overheadInsight}</p>}
          </>
        ) : (
          <div className="chart-empty-placeholder overhead-empty">
            {isRunning
              ? 'Measuring per-worker compute, idle/imbalance, and messaging+scheduling overhead...'
              : 'No benchmark run yet — run Benchmark to inspect per-algorithm compute, idle/imbalance, and messaging+scheduling overhead breakdown.'}
          </div>
        )}
      </article>

      {/* Parallel Computing Insights Modal */}
      {insightsOpen && (
        <div className="insights-modal-backdrop" onClick={() => setInsightsOpen(false)}>
          <div
            className="insights-modal neon-border-card flow-cyan"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Parallel Computing Insights"
          >
            <div className="insights-modal-head">
              <h2>Parallel Computing Insights</h2>
              <button
                type="button"
                className="insights-close-btn"
                onClick={() => setInsightsOpen(false)}
                aria-label="Close Insights"
              >
                &times;
              </button>
            </div>
            <div className="insights-modal-grid">
              <div className="insights-card">
                <span>Detected Hardware</span>
                <strong>{systemInfo?.logicalCores ?? maxWorkers} Logical Cores</strong>
                <small>{systemInfo?.browser ?? 'Browser'} · Timer Δ {systemInfo?.timerResolutionMs?.toFixed(2) ?? '--'} ms</small>
              </div>
              <div className="insights-card">
                <span>Karp-Flatt Analysis</span>
                <strong>
                  {benchmark.estimatedParallelFraction !== null
                    ? `P = ${(benchmark.estimatedParallelFraction * 100).toFixed(1)}%`
                    : 'Not measured yet'}
                </strong>
                <small>
                  Serial fraction e ={' '}
                  {benchmark.karpFlattSerialFraction !== null
                    ? benchmark.karpFlattSerialFraction.toFixed(3)
                    : '--'}
                </small>
              </div>
              <div className="insights-card">
                <span>Arena Race Winner</span>
                <strong>
                  {arena.winnerId
                    ? SCHEDULERS.find((s) => s.id === arena.winnerId)?.name ?? arena.winnerId
                    : 'Not run yet'}
                </strong>
                <small>
                  {arena.speedupVsFcfs !== null
                    ? `${arena.speedupVsFcfs.toFixed(2)}× vs FCFS · ${arena.checksumsMatch ? 'Verified identical' : 'Check mismatch'}`
                    : 'Visit Arena to race all 5 schedulers'}
                </small>
              </div>
            </div>

            {runs.length > 0 && (
              <div className="insights-history">
                <h3>Recent Simulator Runs ({runs.length})</h3>
                <ul>
                  {[...runs].slice(-6).reverse().map((r) => (
                    <li key={r.id}>
                      <span>{r.algorithmName} · {r.taskCount} tasks · {r.workers}w</span>
                      <strong>
                        {Math.round(r.makespanMs)} ms
                        {r.speedup !== null ? ` (${r.speedup.toFixed(2)}×)` : ''}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Publication-Grade Print Report (active in @media print) */}
      <PrintReport
        profile={profile}
        systemInfo={systemInfo}
        maxWorkers={maxWorkers}
        benchmark={benchmark}
        arena={arena}
        runs={runs}
      />

      {/* Interactive On-Screen PDF Preview Modal */}
      {pdfPreviewOpen && (
        <div
          className="pdf-preview-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="PDF Report Preview"
          onClick={() => setPdfPreviewOpen(false)}
        >
          <div className="pdf-preview-toolbar" onClick={(e) => e.stopPropagation()}>
            <div className="pdf-preview-toolbar-title">
              <strong>PDF Benchmark Dossier Preview</strong>
              <span>A4 Portrait &middot; Enable &ldquo;Background graphics&rdquo; in browser print dialog for full color</span>
            </div>
            <div className="pdf-preview-actions">
              <button
                type="button"
                className="pdf-preview-print-btn"
                onClick={() => window.print()}
              >
                <span aria-hidden="true">&#128424;</span>
                <span>Print / Save as PDF</span>
              </button>
              <button
                type="button"
                className="pdf-preview-close-btn"
                onClick={() => setPdfPreviewOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
          <div className="pdf-preview-scroll" onClick={(e) => e.stopPropagation()}>
            <div className="pdf-preview-sheet">
              <PrintReport
                profile={profile}
                systemInfo={systemInfo}
                maxWorkers={maxWorkers}
                benchmark={benchmark}
                arena={arena}
                runs={runs}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

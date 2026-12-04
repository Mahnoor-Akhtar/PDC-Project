import React, { useId, useMemo } from 'react';
import { buildOverheadInsight, computeAmdahlSpeedup } from '../engine/metrics';
import { SCHEDULERS } from '../engine/schedulers';
import type {
  ArenaState,
  BenchmarkState,
  RunRecord,
  SchedulerId,
} from '../engine/types';
import type { UserProfile } from '../store/useSystemStore';
import type { SystemInfo } from '../utils/systemInfo';
import './PrintReport.css';

interface PrintReportProps {
  profile: UserProfile;
  systemInfo: SystemInfo | null;
  maxWorkers: number;
  benchmark: BenchmarkState;
  arena: ArenaState;
  runs: RunRecord[];
}

const PRINT_ALGO_META: Record<
  SchedulerId,
  { color: string; soft: string; short: string }
> = {
  fcfs: { color: '#0284c7', soft: '#e0f2fe', short: 'FCFS' },
  'round-robin': { color: '#9333ea', soft: '#f3e8ff', short: 'RR' },
  sjf: { color: '#16a34a', soft: '#dcfce7', short: 'SJF' },
  'dynamic-queue': { color: '#ea580c', soft: '#ffedd5', short: 'Dyn. Q' },
  'work-stealing': { color: '#0891b2', soft: '#cffafe', short: 'WS' },
};

function formatDateTime(ts: number | null): string {
  const date = ts ? new Date(ts) : new Date();
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRunTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const PrintReport: React.FC<PrintReportProps> = ({
  profile,
  systemInfo,
  maxWorkers,
  benchmark,
  arena,
  runs,
}) => {
  const uid = useId().replace(/:/g, '');
  const speedupGradId = `prSpeedupGrad-${uid}`;
  const effGradId = `prEffGrad-${uid}`;
  const amdahlGradId = `prAmdahlGrad-${uid}`;
  const overheadGradId = `prOverheadGrad-${uid}`;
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
  const logicalCores = systemInfo?.logicalCores ?? maxWorkers;
  const workersUsed = benchmark.workersUsed || maxWorkers;
  const reportTimestamp = benchmark.ts ?? arena.ts ?? Date.now();
  const reportId = `PDSLB-${String(reportTimestamp).slice(-6)}`;

  const latencySavedPct = useMemo(() => {
    if (!hasData || benchmark.seqMs === null || benchmark.bestTimeMs === null || benchmark.seqMs <= 0) {
      return null;
    }
    return ((benchmark.seqMs - benchmark.bestTimeMs) / benchmark.seqMs) * 100;
  }, [benchmark.bestTimeMs, benchmark.seqMs, hasData]);

  const sortedAlgos = useMemo(() => {
    return [...benchmark.algorithms].sort((a, b) => a.medianMs - b.medianMs);
  }, [benchmark.algorithms]);

  // 1. Workers vs Speedup SVG (320 x 168)
  const scalingSvg = useMemo(() => {
    const pts = benchmark.scaling;
    if (pts.length === 0) return null;
    const minX = 42;
    const maxX = 298;
    const minY = 18;
    const maxY = 132;
    const maxW = Math.max(2, pts[pts.length - 1].workers);
    const maxS = Math.max(maxW, ...pts.map((p) => p.speedup), 2);

    const toX = (w: number) =>
      pts.length === 1
        ? minX
        : minX + ((w - 1) / Math.max(1, maxW - 1)) * (maxX - minX);
    const toSY = (s: number) =>
      maxY - (Math.min(maxS, Math.max(0, s)) / maxS) * (maxY - minY);
    const toEY = (effPct: number) =>
      maxY - (Math.min(110, Math.max(0, effPct)) / 110) * (maxY - minY);

    const coords = pts.map((p) => ({
      x: toX(p.workers),
      y: toSY(p.speedup),
      idealY: toSY(p.workers),
      effY: toEY(p.efficiency * 100),
      point: p,
    }));

    const actualLine = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const actualArea =
      coords.length > 1
        ? `${actualLine} L${coords[coords.length - 1].x.toFixed(1)} ${maxY} L${coords[0].x.toFixed(1)} ${maxY} Z`
        : '';
    const idealLine = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.idealY.toFixed(1)}`)
      .join(' ');
    const effLine = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.effY.toFixed(1)}`)
      .join(' ');
    const effArea =
      coords.length > 1
        ? `${effLine} L${coords[coords.length - 1].x.toFixed(1)} ${maxY} L${coords[0].x.toFixed(1)} ${maxY} Z`
        : '';

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((f) => ({
      label: `${(maxS * f).toFixed(maxS >= 8 ? 0 : 1)}×`,
      y: maxY - f * (maxY - minY),
    }));

    return { coords, actualLine, actualArea, idealLine, effLine, effArea, yTicks, maxY, minX, maxX };
  }, [benchmark.scaling]);

  // 2. Amdahl's Law SVG (320 x 168)
  const amdahlSvg = useMemo(() => {
    const N = Math.max(2, workersUsed);
    const pValues = [0.0, 0.2, 0.4, 0.6, 0.8, 0.9, 1.0];
    const minX = 42;
    const maxX = 298;
    const minY = 18;
    const maxY = 132;
    const maxS = Math.max(N, 2);

    const toX = (p: number) => minX + p * (maxX - minX);
    const toY = (s: number) => maxY - (Math.min(maxS, s) / maxS) * (maxY - minY);

    const coords = pValues.map((p) => {
      const s = computeAmdahlSpeedup(p, N);
      return { p, s, x: toX(p), y: toY(s) };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)} ${maxY} L${coords[0].x.toFixed(1)} ${maxY} Z`;

    const measuredP = benchmark.estimatedParallelFraction;
    const marker =
      measuredP !== null && benchmark.bestSpeedup !== null
        ? {
            x: toX(measuredP),
            y: toY(benchmark.bestSpeedup),
            p: measuredP,
            s: benchmark.bestSpeedup,
          }
        : null;

    const yTicks = [1, 0.75, 0.5, 0.25, 0].map((f) => ({
      label: `${(maxS * f).toFixed(maxS >= 8 ? 0 : 1)}×`,
      y: maxY - f * (maxY - minY),
    }));

    return { coords, linePath, areaPath, marker, yTicks, N, minX, maxX, minY, maxY };
  }, [benchmark.bestSpeedup, benchmark.estimatedParallelFraction, workersUsed]);

  // 3. Horizontal Bar SVG for Algorithm Comparison (320 x 168)
  const compareSvg = useMemo(() => {
    if (sortedAlgos.length === 0) return null;
    const maxMs = Math.max(100, ...sortedAlgos.map((a) => a.medianMs)) * 1.18;
    const barStartX = 64;
    const barMaxW = 190;
    const rowH = 26;
    const startY = 18;
    return {
      maxMs,
      barStartX,
      barMaxW,
      rows: sortedAlgos.map((algo, idx) => ({
        algo,
        y: startY + idx * rowH,
        w: Math.max(8, (algo.medianMs / maxMs) * barMaxW),
        isBest: benchmark.bestAlgorithmId === algo.id,
        meta: PRINT_ALGO_META[algo.id],
      })),
    };
  }, [benchmark.bestAlgorithmId, sortedAlgos]);

  const arenaWinnerName = arena.winnerId
    ? SCHEDULERS.find((s) => s.id === arena.winnerId)?.name ?? arena.winnerId
    : null;

  // 4. Overhead Share vs Worker Count SVG (300 x 146)
  const overheadSvg = useMemo(() => {
    if (!hasOverheadData) return null;
    const pts = [...benchmark.scaling].sort((a, b) => a.workers - b.workers);
    const minX = 38;
    const maxX = 282;
    const minY = 16;
    const maxY = 114;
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
      return { workers: p.workers, pct, x: toX(p.workers), y: toY(pct) };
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

  const recentRuns = useMemo(() => [...runs].slice(-8).reverse(), [runs]);

  return (
    <div className="print-report" aria-label="Printable PDF Benchmark Report">
      {/* ==================== PAGE 1: EXECUTIVE DOSSIER ==================== */}
      <div className="pr-page pr-page--first">
        {/* Hero Masthead */}
        <header className="pr-masthead">
          <div className="pr-masthead-glow" aria-hidden="true" />
          <div className="pr-masthead-left">
            <div className="pr-emblem" aria-hidden="true">
              <svg viewBox="0 0 44 44" fill="none">
                <polygon
                  points="22,3 39,12.5 39,31.5 22,41 5,31.5 5,12.5"
                  fill="rgba(56, 246, 255, 0.14)"
                  stroke="#38f6ff"
                  strokeWidth="1.8"
                />
                <polygon
                  points="22,9 33,15.5 33,28.5 22,35 11,28.5 11,15.5"
                  fill="rgba(192, 132, 252, 0.18)"
                  stroke="#c084fc"
                  strokeWidth="1.2"
                />
                <circle cx="22" cy="22" r="4.2" fill="#38f6ff" />
                <path d="M22 3V9M22 35V41M5 12.5L11 15.5M33 28.5L39 31.5M39 12.5L33 15.5M11 28.5L5 31.5" stroke="#7dd3fc" strokeWidth="1.1" />
              </svg>
            </div>
            <div>
              <div className="pr-kicker">PDSLB &middot; PARALLEL COMPUTING BENCHMARK DOSSIER</div>
              <h1 className="pr-title">
                Parallel Task Scheduling &amp; <span>Load Balancing</span>
              </h1>
              <p className="pr-subtitle">
                Empirical Multi-Worker Speedup, Scaling Efficiency &amp; Amdahl Telemetry Report
              </p>
            </div>
          </div>

          <div className="pr-masthead-meta">
            <div className="pr-meta-row">
              <span>Report ID</span>
              <strong>{reportId}</strong>
            </div>
            <div className="pr-meta-row">
              <span>Generated</span>
              <strong>{formatDateTime(reportTimestamp)}</strong>
            </div>
            <div className="pr-verify-pill">
              <span className="pr-verify-dot" />
              <span>
                {hasData
                  ? `${benchmark.taskCount} Seeded Tasks \u00d7 ${benchmark.reps} Reps`
                  : 'System Telemetry Snapshot'}
              </span>
            </div>
          </div>
        </header>

        {/* Researcher & Environment Strip */}
        <section className="pr-env-grid" aria-label="Researcher and Hardware Profile">
          <div className="pr-env-card">
            <span className="pr-env-label">Researcher / Profile</span>
            <strong className="pr-env-value">{profile.name || 'PDSLB Researcher'}</strong>
            <span className="pr-env-sub">
              {profile.rollNo ? `ID: ${profile.rollNo}` : 'ID: —'}
              {profile.group ? ` \u00b7 ${profile.group}` : ''}
            </span>
          </div>

          <div className="pr-env-card">
            <span className="pr-env-label">Compute Hardware</span>
            <strong className="pr-env-value">
              {logicalCores} Logical Cores{systemInfo?.coresEstimated ? ' (Est.)' : ''}
            </strong>
            <span className="pr-env-sub">
              {systemInfo?.deviceMemoryGB ? `${systemInfo.deviceMemoryGB} GB RAM` : 'Memory Managed'} &middot; {systemInfo?.platform ?? 'Desktop'}
            </span>
          </div>

          <div className="pr-env-card">
            <span className="pr-env-label">Runtime Environment</span>
            <strong className="pr-env-value">{systemInfo?.browser ?? 'Web Browser'}</strong>
            <span className="pr-env-sub">
              Timer &Delta; {systemInfo?.timerResolutionMs !== null && systemInfo?.timerResolutionMs !== undefined ? `${systemInfo.timerResolutionMs.toFixed(2)} ms` : 'Standard'} &middot; Web Workers
            </span>
          </div>

          <div className="pr-env-card">
            <span className="pr-env-label">Benchmark Configuration</span>
            <strong className="pr-env-value">
              {hasData ? `${workersUsed} Workers \u00b7 5 Algorithms` : `${maxWorkers} Workers Ready`}
            </strong>
            <span className="pr-env-sub">
              {hasData && benchmark.seqMs !== null
                ? `Seq Baseline: ${Math.round(benchmark.seqMs)} ms`
                : 'Awaiting Benchmark Execution'}
            </span>
          </div>
        </section>

        {/* Executive KPI Trio */}
        <section className="pr-kpi-grid" aria-label="Key Performance Indicators">
          <div className="pr-kpi-card pr-kpi-card--cyan">
            <div className="pr-kpi-top">
              <span className="pr-kpi-label">Peak Speedup</span>
              <span className="pr-kpi-badge pr-kpi-badge--cyan">
                {hasData ? `${workersUsed}W Max` : 'Idle'}
              </span>
            </div>
            <div className="pr-kpi-value">
              {hasData && benchmark.bestSpeedup !== null
                ? `${benchmark.bestSpeedup.toFixed(2)}\u00d7`
                : '—'}
            </div>
            <div className="pr-kpi-bar">
              <div
                className="pr-kpi-bar-fill pr-kpi-bar-fill--cyan"
                style={{
                  width:
                    hasData && benchmark.bestSpeedup !== null
                      ? `${Math.min(100, Math.max(8, (benchmark.bestSpeedup / Math.max(1, workersUsed)) * 100))}%`
                      : '0%',
                }}
              />
            </div>
            <div className="pr-kpi-sub">
              {hasData && benchmark.seqMs !== null
                ? `Against ${Math.round(benchmark.seqMs)} ms 1-worker baseline`
                : 'Run benchmark to measure multi-core gain'}
            </div>
          </div>

          <div className="pr-kpi-card pr-kpi-card--violet">
            <div className="pr-kpi-top">
              <span className="pr-kpi-label">Parallel Efficiency</span>
              <span className="pr-kpi-badge pr-kpi-badge--violet">Karp-Flatt</span>
            </div>
            <div className="pr-kpi-value">
              {hasData && benchmark.bestEfficiency !== null
                ? `${(benchmark.bestEfficiency * 100).toFixed(1)}%`
                : '—'}
            </div>
            <div className="pr-kpi-bar">
              <div
                className="pr-kpi-bar-fill pr-kpi-bar-fill--violet"
                style={{
                  width:
                    hasData && benchmark.bestEfficiency !== null
                      ? `${Math.min(100, Math.max(6, benchmark.bestEfficiency * 100))}%`
                      : '0%',
                }}
              />
            </div>
            <div className="pr-kpi-sub">
              {benchmark.estimatedParallelFraction !== null
                ? `Parallel fraction P \u2248 ${(benchmark.estimatedParallelFraction * 100).toFixed(1)}% (e = ${benchmark.karpFlattSerialFraction?.toFixed(3) ?? '—'})`
                : 'Efficiency = Speedup / Workers'}
            </div>
          </div>

          <div className="pr-kpi-card pr-kpi-card--emerald">
            <div className="pr-kpi-top">
              <span className="pr-kpi-label">Best Parallel Makespan</span>
              <span className="pr-kpi-badge pr-kpi-badge--emerald">
                {latencySavedPct !== null ? `-${latencySavedPct.toFixed(0)}% Time` : 'Champion'}
              </span>
            </div>
            <div className="pr-kpi-value">
              {hasData && benchmark.bestTimeMs !== null
                ? `${Math.round(benchmark.bestTimeMs)} ms`
                : '—'}
            </div>
            <div className="pr-kpi-bar">
              <div
                className="pr-kpi-bar-fill pr-kpi-bar-fill--emerald"
                style={{
                  width: latencySavedPct !== null ? `${Math.min(100, Math.max(12, latencySavedPct))}%` : '0%',
                }}
              />
            </div>
            <div className="pr-kpi-sub">
              {hasData && benchmark.bestAlgorithmName
                ? `Champion: ${benchmark.bestAlgorithmName}`
                : 'Fastest median scheduler execution'}
            </div>
          </div>
        </section>

        {/* Executive Analytical Summary */}
        <section className="pr-verdict-box" aria-label="Executive Analytical Summary">
          <div className="pr-verdict-icon" aria-hidden="true">&#9733;</div>
          <div>
            <h2>Executive Telemetry Summary</h2>
            <p>
              {hasData && benchmark.bestAlgorithmName && benchmark.bestSpeedup !== null && benchmark.bestEfficiency !== null ? (
                <>
                  Across a deterministic {benchmark.taskCount}-task mixed compute suite ({benchmark.reps} repetitions per point),{' '}
                  <strong>{benchmark.bestAlgorithmName}</strong> achieved the lowest median makespan at{' '}
                  <strong>{Math.round(benchmark.bestTimeMs ?? 0)} ms</strong>, delivering{' '}
                  <strong>{benchmark.bestSpeedup.toFixed(2)}&times;</strong> speedup and{' '}
                  <strong>{(benchmark.bestEfficiency * 100).toFixed(1)}%</strong> worker efficiency across{' '}
                  {workersUsed} Web Workers.{' '}
                  {benchmark.estimatedParallelFraction !== null && (
                    <>
                      Karp-Flatt telemetry estimates an effective parallelizable fraction of{' '}
                      <strong>P &approx; {(benchmark.estimatedParallelFraction * 100).toFixed(1)}%</strong>{' '}
                      (serial overhead e = {benchmark.karpFlattSerialFraction?.toFixed(3) ?? '—'}), reflecting Web Worker{' '}
                      <code>postMessage</code> dispatch latency and OS core scheduling dynamics.
                    </>
                  )}
                </>
              ) : (
                <>
                  Hardware capabilities detected ({logicalCores} logical cores on {systemInfo?.platform ?? 'this host'}). Execute the Analytics Benchmark Suite to populate multi-worker scaling curves, 5-scheduler comparative medians, and Karp-Flatt parallel fraction telemetry.
                </>
              )}
            </p>
          </div>
        </section>

        {/* 2x2 Publication-Grade Print Charts */}
        <section className="pr-charts-grid" aria-label="Performance Telemetry Charts">
          {/* Chart 1: Workers vs Speedup */}
          <article className="pr-chart-card">
            <div className="pr-chart-head">
              <h3>Workers vs. Speedup Scaling</h3>
              <div className="pr-chart-legend">
                <span><i style={{ background: '#0284c7' }} /> Measured</span>
                <span><i className="pr-legend-dash" /> Ideal (y=x)</span>
              </div>
            </div>
            {scalingSvg ? (
              <svg className="pr-chart-svg" viewBox="0 0 320 164">
                <defs>
                  <linearGradient id={speedupGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284c7" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[18, 46.5, 75, 103.5, 132].map((y) => (
                  <line key={y} x1={scalingSvg.minX} y1={y} x2={scalingSvg.maxX} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                ))}
                <line x1={scalingSvg.minX} y1="14" x2={scalingSvg.minX} y2={scalingSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                <line x1={scalingSvg.minX} y1={scalingSvg.maxY} x2={scalingSvg.maxX} y2={scalingSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                {scalingSvg.yTicks.map((t, i) => (
                  <text key={i} x={scalingSvg.minX - 6} y={t.y + 3} textAnchor="end" fill="#475569" fontSize="8.5" fontWeight="600">
                    {t.label}
                  </text>
                ))}
                {scalingSvg.coords.map((c) => (
                  <text key={c.point.workers} x={c.x} y="145" textAnchor="middle" fill="#475569" fontSize="8.5" fontWeight="600">
                    {c.point.workers}
                  </text>
                ))}
                <text x="170" y="159" textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="700">
                  Worker Count (N)
                </text>
                {scalingSvg.actualArea && <path d={scalingSvg.actualArea} fill={`url(#${speedupGradId})`} />}
                <path d={scalingSvg.idealLine} fill="none" stroke="#64748b" strokeWidth="1.5" strokeDasharray="5 4" />
                <path d={scalingSvg.actualLine} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                {scalingSvg.coords.map((c, idx) => (
                  <g key={c.point.workers}>
                    <circle cx={c.x} cy={c.y} r="3.6" fill="#ffffff" stroke="#0284c7" strokeWidth="2" />
                    {(idx === 0 || idx === scalingSvg.coords.length - 1 || idx % 2 === 0) && (
                      <text x={c.x} y={Math.max(12, c.y - 7)} textAnchor="middle" fill="#0369a1" fontSize="8" fontWeight="700">
                        {c.point.speedup.toFixed(2)}&times;
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            ) : (
              <div className="pr-chart-empty">No scaling sweep recorded yet</div>
            )}
          </article>

          {/* Chart 2: Parallel Efficiency Curve */}
          <article className="pr-chart-card">
            <div className="pr-chart-head">
              <h3>Parallel Efficiency Curve</h3>
              <div className="pr-chart-legend">
                <span><i style={{ background: '#a21caf' }} /> Efficiency (%)</span>
              </div>
            </div>
            {scalingSvg ? (
              <svg className="pr-chart-svg" viewBox="0 0 320 164">
                <defs>
                  <linearGradient id={effGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a21caf" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#a21caf" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[18, 46.5, 75, 103.5, 132].map((y) => (
                  <line key={y} x1={scalingSvg.minX} y1={y} x2={scalingSvg.maxX} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                ))}
                <line x1={scalingSvg.minX} y1="14" x2={scalingSvg.minX} y2={scalingSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                <line x1={scalingSvg.minX} y1={scalingSvg.maxY} x2={scalingSvg.maxX} y2={scalingSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                {['100%', '75%', '50%', '25%', '0%'].map((lbl, i) => (
                  <text key={lbl} x={scalingSvg.minX - 6} y={24 + i * 27} textAnchor="end" fill="#475569" fontSize="8.5" fontWeight="600">
                    {lbl}
                  </text>
                ))}
                {scalingSvg.coords.map((c) => (
                  <text key={c.point.workers} x={c.x} y="145" textAnchor="middle" fill="#475569" fontSize="8.5" fontWeight="600">
                    {c.point.workers}
                  </text>
                ))}
                <text x="170" y="159" textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="700">
                  Worker Count (N)
                </text>
                {scalingSvg.effArea && <path d={scalingSvg.effArea} fill={`url(#${effGradId})`} />}
                <path d={scalingSvg.effLine} fill="none" stroke="#a21caf" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                {scalingSvg.coords.map((c, idx) => (
                  <g key={c.point.workers}>
                    <circle cx={c.x} cy={c.effY} r="3.6" fill="#ffffff" stroke="#a21caf" strokeWidth="2" />
                    {(idx === 0 || idx === scalingSvg.coords.length - 1 || idx % 2 === 0) && (
                      <text x={c.x} y={Math.max(12, c.effY - 7)} textAnchor="middle" fill="#86198f" fontSize="8" fontWeight="700">
                        {Math.round(c.point.efficiency * 100)}%
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            ) : (
              <div className="pr-chart-empty">No efficiency curve recorded yet</div>
            )}
          </article>

          {/* Chart 3: Algorithm Comparison (Ranked Horizontal Bars) */}
          <article className="pr-chart-card">
            <div className="pr-chart-head">
              <h3>Algorithm Makespan Comparison</h3>
              <div className="pr-chart-legend">
                <span>Lower is faster (ms)</span>
              </div>
            </div>
            {compareSvg ? (
              <svg className="pr-chart-svg" viewBox="0 0 320 164">
                {compareSvg.rows.map((row) => (
                  <g key={row.algo.id}>
                    <text
                      x={compareSvg.barStartX - 6}
                      y={row.y + 12}
                      textAnchor="end"
                      fill={row.isBest ? '#0f172a' : '#334155'}
                      fontSize="9"
                      fontWeight={row.isBest ? '800' : '600'}
                    >
                      {row.isBest ? `\u2605 ${row.meta.short}` : row.meta.short}
                    </text>
                    <rect
                      x={compareSvg.barStartX}
                      y={row.y + 1}
                      width={compareSvg.barMaxW}
                      height="15"
                      rx="4"
                      fill="#f1f5f9"
                    />
                    <rect
                      x={compareSvg.barStartX}
                      y={row.y + 1}
                      width={row.w}
                      height="15"
                      rx="4"
                      fill={row.meta.color}
                    />
                    <text
                      x={compareSvg.barStartX + row.w + 6}
                      y={row.y + 12}
                      fill="#0f172a"
                      fontSize="8.5"
                      fontWeight="700"
                    >
                      {Math.round(row.algo.medianMs)} ms
                    </text>
                  </g>
                ))}
                <text x="160" y="159" textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="700">
                  Median Execution Time across {workersUsed} Workers
                </text>
              </svg>
            ) : (
              <div className="pr-chart-empty">No algorithm comparison recorded yet</div>
            )}
          </article>

          {/* Chart 4: Amdahl's Law Theoretical Ceiling */}
          <article className="pr-chart-card">
            <div className="pr-chart-head">
              <h3>Amdahl&apos;s Law (N={amdahlSvg.N})</h3>
              <div className="pr-chart-legend">
                <span><i style={{ background: '#16a34a' }} /> Theoretical</span>
                {amdahlSvg.marker && <span><i style={{ background: '#0284c7' }} /> Measured</span>}
              </div>
            </div>
            <svg className="pr-chart-svg" viewBox="0 0 320 164">
              <defs>
                <linearGradient id={amdahlGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16a34a" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#16a34a" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[18, 46.5, 75, 103.5, 132].map((y) => (
                <line key={y} x1={amdahlSvg.minX} y1={y} x2={amdahlSvg.maxX} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              ))}
              <line x1={amdahlSvg.minX} y1="14" x2={amdahlSvg.minX} y2={amdahlSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
              <line x1={amdahlSvg.minX} y1={amdahlSvg.maxY} x2={amdahlSvg.maxX} y2={amdahlSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
              {amdahlSvg.yTicks.map((t, idx) => (
                <text key={idx} x={amdahlSvg.minX - 6} y={t.y + 3} textAnchor="end" fill="#475569" fontSize="8.5" fontWeight="600">
                  {t.label}
                </text>
              ))}
              {['0.0', '0.2', '0.4', '0.6', '0.8', '1.0'].map((lbl, idx) => (
                <text
                  key={lbl}
                  x={amdahlSvg.minX + idx * ((amdahlSvg.maxX - amdahlSvg.minX) / 5)}
                  y="145"
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="8.5"
                  fontWeight="600"
                >
                  {lbl}
                </text>
              ))}
              <text x="170" y="159" textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="700">
                Parallelizable Fraction (P)
              </text>
              <path d={amdahlSvg.areaPath} fill={`url(#${amdahlGradId})`} />
              <path d={amdahlSvg.linePath} fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {amdahlSvg.coords.map((c, idx) => (
                <circle key={idx} cx={c.x} cy={c.y} r="3" fill="#ffffff" stroke="#15803d" strokeWidth="1.7" />
              ))}
              {amdahlSvg.marker && (
                <g>
                  <line
                    x1={amdahlSvg.marker.x}
                    y1={amdahlSvg.marker.y}
                    x2={amdahlSvg.marker.x}
                    y2={amdahlSvg.maxY}
                    stroke="#0284c7"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={amdahlSvg.marker.x}
                    cy={amdahlSvg.marker.y}
                    r="5.5"
                    fill="#0284c7"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={Math.min(amdahlSvg.maxX - 24, amdahlSvg.marker.x)}
                    y={Math.max(13, amdahlSvg.marker.y - 9)}
                    textAnchor="middle"
                    fill="#0369a1"
                    fontSize="8"
                    fontWeight="800"
                  >
                    P={amdahlSvg.marker.p.toFixed(2)} ({amdahlSvg.marker.s.toFixed(2)}&times;)
                  </text>
                </g>
              )}
            </svg>
          </article>
        </section>

        <footer className="pr-page-footer">
          <span>PDSLB Parallel Computing Analytics &middot; Page 1</span>
          <span>{profile.name ? `${profile.name} (${profile.group || 'PDSLB'})` : 'Deterministic Web Worker Benchmark'}</span>
        </footer>
      </div>

      {/* ==================== PAGE 2: DETAILED TABLES & TELEMETRY ==================== */}
      {(hasData || arena.algorithms.length > 0 || recentRuns.length > 0) && (
        <div className="pr-page pr-page--second">
          <div className="pr-running-head">
            <div className="pr-running-brand">
              <span className="pr-running-dot" />
              <strong>PDSLB</strong>
              <span>&middot; Detailed Telemetry &amp; Verification Matrix</span>
            </div>
            <span className="pr-running-meta">
              {reportId} &middot; {formatDateTime(reportTimestamp)}
            </span>
          </div>

          {/* 1. Algorithm Comparison Matrix */}
          {hasData && (
            <section className="pr-section-card">
              <div className="pr-section-title">
                <h2>1. Five-Scheduler Benchmark Matrix</h2>
                <span>
                  {benchmark.taskCount} tasks &middot; {workersUsed} workers &middot; median of {benchmark.reps} runs
                </span>
              </div>
              <table className="pr-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Algorithm</th>
                    <th>Seq Baseline</th>
                    <th>Parallel Median</th>
                    <th>IQR Spread</th>
                    <th>Speedup</th>
                    <th>Efficiency</th>
                    <th>Compute / Idle / Msg+Sched</th>
                    <th>Checksum</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAlgos.map((row, idx) => {
                    const isBest = benchmark.bestAlgorithmId === row.id;
                    const meta = PRINT_ALGO_META[row.id];
                    const hasRowOverhead =
                      typeof row.usefulComputePct === 'number' &&
                      typeof row.idleImbalancePct === 'number' &&
                      typeof row.messagingSchedulingPct === 'number';
                    return (
                      <tr key={row.id} className={isBest ? 'pr-row-best' : ''}>
                        <td className="pr-td-center">
                          <span className={`pr-rank-pill ${isBest ? 'pr-rank-pill--best' : ''}`}>
                            #{idx + 1}
                          </span>
                        </td>
                        <td>
                          <span className="pr-algo-name">
                            <i className="pr-dot" style={{ backgroundColor: meta.color }} />
                            <span>{row.name}</span>
                            {isBest && <em className="pr-best-tag">&#9733; CHAMPION</em>}
                          </span>
                        </td>
                        <td>{benchmark.seqMs !== null ? `${Math.round(benchmark.seqMs)} ms` : '—'}</td>
                        <td><strong>{Math.round(row.medianMs)} ms</strong></td>
                        <td>&plusmn;{row.iqrMs.toFixed(1)} ms</td>
                        <td><strong>{row.speedup.toFixed(2)}&times;</strong></td>
                        <td>{(row.efficiency * 100).toFixed(1)}%</td>
                        <td>
                          {hasRowOverhead
                            ? `${row.usefulComputePct!.toFixed(1)}% / ${row.idleImbalancePct!.toFixed(1)}% / ${row.messagingSchedulingPct!.toFixed(1)}%`
                            : '—'}
                        </td>
                        <td className="pr-mono">0x{row.checksum.toString(16)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* 2. Worker Scaling Sweep Table */}
          {benchmark.scaling.length > 0 && (
            <section className="pr-section-card">
              <div className="pr-section-title">
                <h2>2. Multi-Worker Scaling Sweep</h2>
                <span>Single-worker baseline to {workersUsed}-worker peak concurrency</span>
              </div>
              <table className="pr-table">
                <thead>
                  <tr>
                    <th>Workers (N)</th>
                    <th>Median Makespan</th>
                    <th>IQR Spread</th>
                    <th>Actual Speedup</th>
                    <th>Ideal Linear</th>
                    <th>Efficiency</th>
                    <th>Overhead Share</th>
                    <th>Scaling Bar</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.scaling.map((pt) => {
                    const ratio = Math.min(100, Math.max(4, (pt.speedup / Math.max(1, workersUsed)) * 100));
                    return (
                      <tr key={pt.workers}>
                        <td><strong>{pt.workers} {pt.workers === 1 ? 'Worker' : 'Workers'}</strong></td>
                        <td>{Math.round(pt.medianMs)} ms</td>
                        <td>&plusmn;{pt.iqrMs.toFixed(1)} ms</td>
                        <td><strong>{pt.speedup.toFixed(2)}&times;</strong></td>
                        <td>{pt.workers}.00&times;</td>
                        <td>{(pt.efficiency * 100).toFixed(1)}%</td>
                        <td>
                          {typeof pt.overheadShare === 'number'
                            ? `${(pt.overheadShare * 100).toFixed(1)}%`
                            : '—'}
                        </td>
                        <td>
                          <div className="pr-mini-bar">
                            <div className="pr-mini-bar-fill" style={{ width: `${ratio}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* 3. Overhead Breakdown Section */}
          {hasData && (
            <section className="pr-section-card">
              <div className="pr-section-title">
                <h2>3. Overhead Breakdown &amp; Capacity Partition</h2>
                <span>100% = Makespan &times; Workers across {workersUsed} Workers</span>
              </div>
              {hasOverheadData && overheadSvg ? (
                <>
                  <div className="pr-overhead-grid">
                    <div className="pr-overhead-bars">
                      <div className="pr-overhead-legend">
                        <span><i style={{ background: '#0284c7' }} /> Useful Compute</span>
                        <span><i style={{ background: '#ea580c' }} /> Idle / Imbalance</span>
                        <span><i style={{ background: '#a21caf' }} /> Messaging + Scheduling</span>
                      </div>
                      {benchmark.algorithms.map((algo) => {
                        const computePct = algo.usefulComputePct ?? 0;
                        const idlePct = algo.idleImbalancePct ?? 0;
                        const msgPct = algo.messagingSchedulingPct ?? 0;
                        return (
                          <div key={algo.id} className="pr-overhead-row">
                            <span className="pr-overhead-label">{algo.name}</span>
                            <div className="pr-overhead-track">
                              <div className="pr-ov-compute" style={{ width: `${computePct}%` }} />
                              <div className="pr-ov-idle" style={{ width: `${idlePct}%` }} />
                              <div className="pr-ov-msg" style={{ width: `${msgPct}%` }} />
                            </div>
                            <span className="pr-overhead-nums">
                              {computePct.toFixed(1)}% / {idlePct.toFixed(1)}% / {msgPct.toFixed(1)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pr-overhead-curve">
                      <svg className="pr-chart-svg" viewBox="0 0 300 142">
                        <defs>
                          <linearGradient id={overheadGradId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#ea580c" stopOpacity="0.24" />
                            <stop offset="100%" stopColor="#ea580c" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        {overheadSvg.yTicks.map((t, idx) => (
                          <g key={idx}>
                            <line
                              x1={overheadSvg.minX}
                              y1={t.y}
                              x2={overheadSvg.maxX}
                              y2={t.y}
                              stroke="#e2e8f0"
                              strokeWidth="1"
                            />
                            <text x={overheadSvg.minX - 5} y={t.y + 3} textAnchor="end" fill="#475569" fontSize="8" fontWeight="600">
                              {t.label}
                            </text>
                          </g>
                        ))}
                        <line x1={overheadSvg.minX} y1="12" x2={overheadSvg.minX} y2={overheadSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                        <line x1={overheadSvg.minX} y1={overheadSvg.maxY} x2={overheadSvg.maxX} y2={overheadSvg.maxY} stroke="#94a3b8" strokeWidth="1.1" />
                        {overheadSvg.coords.map((c) => (
                          <text key={c.workers} x={c.x} y="126" textAnchor="middle" fill="#475569" fontSize="8" fontWeight="600">
                            {c.workers}
                          </text>
                        ))}
                        <text x="160" y="138" textAnchor="middle" fill="#64748b" fontSize="8" fontWeight="700">
                          Overhead Share vs. Worker Count (N)
                        </text>
                        {overheadSvg.areaPath && (
                          <path d={overheadSvg.areaPath} fill={`url(#${overheadGradId})`} />
                        )}
                        <path d={overheadSvg.linePath} fill="none" stroke="#ea580c" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
                        {overheadSvg.coords.map((c, idx) => (
                          <g key={c.workers}>
                            <circle cx={c.x} cy={c.y} r="3.4" fill="#ffffff" stroke="#ea580c" strokeWidth="2" />
                            {(idx === 0 || idx === overheadSvg.coords.length - 1 || idx % 2 === 0) && (
                              <text x={c.x} y={Math.max(11, c.y - 7)} textAnchor="middle" fill="#c2410c" fontSize="7.8" fontWeight="700">
                                {c.pct.toFixed(1)}%
                              </text>
                            )}
                          </g>
                        ))}
                      </svg>
                    </div>
                  </div>
                  {overheadInsight && <p className="pr-overhead-insight">{overheadInsight}</p>}
                </>
              ) : (
                <div className="pr-chart-empty">
                  Re-run Benchmark to capture per-worker compute, idle/imbalance, and messaging+scheduling overhead telemetry.
                </div>
              )}
            </section>
          )}

          {/* Arena Multi-Scheduler Race Summary (if available) */}
          {arena.algorithms.length > 0 && (
            <section className="pr-section-card">
              <div className="pr-section-title">
                <h2>{hasData ? (benchmark.scaling.length > 0 ? '4.' : '3.') : '1.'} Arena Multi-Scheduler Race Telemetry</h2>
                <span>
                  Preset: <strong>{arena.preset}</strong> &middot; {arena.taskCount} tasks &middot; {arena.workersUsed} workers &middot;{' '}
                  {arena.checksumsMatch ? 'Checksums Identical' : 'Checksum Mismatch'}
                </span>
              </div>
              <div className="pr-chip-strip">
                <span className="pr-chip">
                  Winner: <strong>{arenaWinnerName ?? '—'}</strong>
                </span>
                <span className="pr-chip">
                  Speedup vs FCFS: <strong>{arena.speedupVsFcfs !== null ? `${arena.speedupVsFcfs.toFixed(2)}\u00d7` : '—'}</strong>
                </span>
                <span className="pr-chip">
                  Workload Skew CV: <strong>{arena.skewCv !== null ? arena.skewCv.toFixed(2) : '—'}</strong>
                </span>
                <span className="pr-chip">
                  Heaviest Task Share: <strong>{arena.heaviestTaskPct !== null ? `${arena.heaviestTaskPct.toFixed(1)}%` : '—'}</strong>
                </span>
              </div>
              <table className="pr-table pr-table--compact">
                <thead>
                  <tr>
                    <th>Algorithm</th>
                    <th>Median (ms)</th>
                    <th>IQR (ms)</th>
                    <th>Imbalance Ratio</th>
                    <th>Work Steals</th>
                    <th>Checksum</th>
                  </tr>
                </thead>
                <tbody>
                  {arena.algorithms.map((a) => (
                    <tr key={a.id} className={arena.winnerId === a.id ? 'pr-row-best' : ''}>
                      <td>
                        <span className="pr-algo-name">
                          <i className="pr-dot" style={{ backgroundColor: PRINT_ALGO_META[a.id].color }} />
                          <span>{a.name}</span>
                        </span>
                      </td>
                      <td><strong>{Math.round(a.medianMs)} ms</strong></td>
                      <td>&plusmn;{a.iqrMs.toFixed(1)}</td>
                      <td>{a.imbalanceRatio.toFixed(2)}&times;</td>
                      <td>{a.stealCount}</td>
                      <td className="pr-mono">0x{a.checksum.toString(16)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Recent Simulator Run History (if available) */}
          {recentRuns.length > 0 && (
            <section className="pr-section-card">
              <div className="pr-section-title">
                <h2>
                  {(hasData ? (benchmark.scaling.length > 0 ? 3 : 2) : 0) +
                    (arena.algorithms.length > 0 ? 1 : 0) +
                    1}
                  . Recent Simulator Execution History
                </h2>
                <span>Showing latest {recentRuns.length} of {runs.length} recorded simulation runs</span>
              </div>
              <table className="pr-table pr-table--compact">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Algorithm</th>
                    <th>Workload</th>
                    <th>Tasks / Workers</th>
                    <th>Makespan</th>
                    <th>Speedup</th>
                    <th>Efficiency</th>
                    <th>Imbalance</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRuns.map((r) => (
                    <tr key={r.id}>
                      <td>{formatRunTime(r.ts)}</td>
                      <td><strong>{r.algorithmName}</strong></td>
                      <td>{r.workloadType}</td>
                      <td>{r.taskCount} / {r.workers}w</td>
                      <td>{Math.round(r.makespanMs)} ms</td>
                      <td>{r.speedup !== null ? `${r.speedup.toFixed(2)}\u00d7` : '—'}</td>
                      <td>{r.efficiency !== null ? `${(r.efficiency * 100).toFixed(1)}%` : '—'}</td>
                      <td>{r.imbalanceRatio.toFixed(2)}&times;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Methodology & Limitations */}
          <section className="pr-methodology">
            <div>
              <h3>Methodology &amp; Formulas</h3>
              <p>
                Speedup <code>S(N) = T(1) / T(N)</code> and Efficiency <code>E(N) = S(N) / N</code> are computed from real Web Worker execution medians (IQR reported to reject OS jitter). Serial fraction follows the Karp-Flatt metric <code>e = (1/S - 1/N) / (1 - 1/N)</code>.
              </p>
            </div>
            <div>
              <h3>Architectural Boundaries</h3>
              <p>
                Browser sandboxing limits thread pinning and shared cache awareness; <code>postMessage</code> structured cloning and host thermal throttling bound sub-millisecond task granularity. All deterministic checksums verify identical computation output across schedulers.
              </p>
            </div>
          </section>

          <footer className="pr-page-footer">
            <span>PDSLB &middot; Parallel Task Scheduling &amp; Load Balancing System</span>
            <span>Verified Telemetry Report &middot; Page 2</span>
          </footer>
        </div>
      )}
    </div>
  );
};

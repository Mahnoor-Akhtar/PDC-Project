import React, { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeEngineEvents } from '../engine/eventBus';
import { useSystemStore } from '../store/useSystemStore';
import { HexCrystalCard } from './HexCrystalCard';
import {
  CheckCircleIcon,
  GearCogIcon,
  MetricsTrendIcon,
  ReactAtomIcon,
  SchedulerCalendarIcon,
} from './Icons';
import { SectionHeader } from './SectionHeader';
import './ArchitectureView.css';

type ArchNodeId = 'ui' | 'scheduler' | 'workers' | 'metrics';

interface LiveTelemetry {
  isLive: boolean;
  strategyId: string | null;
  workers: number;
  taskCount: number;
  dispatchedCount: number;
  completedCount: number;
  stealCount: number;
  activeWorkerFlags: [boolean, boolean, boolean, boolean];
  lastMakespanMs: number | null;
}

const NodeDownStem: React.FC<{ tone: 'cyan' | 'violet' | 'lime' | 'blue' }> = ({ tone }) => (
  <span className={`node-down-stem node-down-stem--${tone}`} aria-hidden="true">
    <span className="node-stem-pulse" />
  </span>
);

export const ArchitectureView: React.FC = () => {
  const [selectedModule, setSelectedModule] = useState<ArchNodeId | null>('scheduler');

  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const schedulers = useSystemStore((s) => s.schedulers);
  const simulatorSettings = useSystemStore((s) => s.simulatorSettings);
  const simulatorLive = useSystemStore((s) => s.simulatorLive);
  const runs = useSystemStore((s) => s.runs);
  const problem = useSystemStore((s) => s.problem);

  const [telemetry, setTelemetry] = useState<LiveTelemetry>(() => ({
    isLive: simulatorLive.status === 'running',
    strategyId: simulatorLive.status === 'running' ? simulatorSettings.algorithm : null,
    workers: maxWorkers,
    taskCount: simulatorLive.status === 'running' ? simulatorLive.totalCount : 0,
    dispatchedCount: simulatorLive.status === 'running' ? simulatorLive.doneCount + simulatorLive.runningCount : 0,
    completedCount: simulatorLive.status === 'running' ? simulatorLive.doneCount : 0,
    stealCount: 0,
    activeWorkerFlags: [false, false, false, false],
    lastMakespanMs: null,
  }));

  const mutableRef = useRef<LiveTelemetry>(telemetry);
  const flushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const scheduleFlush = () => {
      if (flushTimerRef.current !== null) return;
      flushTimerRef.current = window.setTimeout(() => {
        flushTimerRef.current = null;
        setTelemetry({ ...mutableRef.current });
      }, 100);
    };

    const unsubscribe = subscribeEngineEvents((event) => {
      const cur = mutableRef.current;
      if (event.type === 'runStart') {
        mutableRef.current = {
          isLive: true,
          strategyId: event.strategyId,
          workers: event.workers,
          taskCount: event.taskCount,
          dispatchedCount: 0,
          completedCount: 0,
          stealCount: 0,
          activeWorkerFlags: [false, false, false, false],
          lastMakespanMs: cur.lastMakespanMs,
        };
        scheduleFlush();
      } else if (event.type === 'dispatch') {
        const flags: [boolean, boolean, boolean, boolean] = [...cur.activeWorkerFlags];
        const bucket = event.workerId < 3 ? event.workerId : 3;
        flags[bucket] = true;
        mutableRef.current = {
          ...cur,
          isLive: true,
          dispatchedCount: cur.dispatchedCount + 1,
          activeWorkerFlags: flags,
        };
        scheduleFlush();
      } else if (event.type === 'result') {
        mutableRef.current = {
          ...cur,
          completedCount: cur.completedCount + 1,
        };
        scheduleFlush();
      } else if (event.type === 'steal') {
        mutableRef.current = {
          ...cur,
          stealCount: cur.stealCount + 1,
        };
        scheduleFlush();
      } else if (event.type === 'runEnd') {
        mutableRef.current = {
          ...cur,
          isLive: false,
          strategyId: event.strategyId,
          activeWorkerFlags: [false, false, false, false],
          lastMakespanMs: event.makespanMs,
        };
        scheduleFlush();
      }
    });

    return () => {
      unsubscribe();
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, []);

  const latestRun = runs.length > 0 ? runs[runs.length - 1] : null;
  const activeStrategyObj = schedulers.find(
    (s) => s.id === (telemetry.strategyId ?? simulatorSettings.algorithm)
  );
  const strategyLabel = activeStrategyObj?.name ?? telemetry.strategyId ?? simulatorSettings.algorithm;

  const displayWorkerCount = telemetry.isLive ? telemetry.workers : maxWorkers;
  const workerNodes = [
    { id: 'w1', label: 'Worker 1', tone: 'cyan' as const, active: telemetry.activeWorkerFlags[0] },
    { id: 'w2', label: 'Worker 2', tone: 'magenta' as const, active: telemetry.activeWorkerFlags[1] },
    { id: 'w3', label: 'Worker 3', tone: 'lime' as const, active: telemetry.activeWorkerFlags[2] },
  ];

  const hasAnyTelemetry =
    telemetry.isLive ||
    telemetry.completedCount > 0 ||
    latestRun !== null ||
    problem.status === 'done';

  const moduleDetails = useMemo(() => {
    const idleNotice =
      'Idle — start a run in Simulator, Problem, or Arena to inspect live events.';

    const lastMakespan =
      telemetry.lastMakespanMs ??
      latestRun?.makespanMs ??
      problem.afterMakespanMs ??
      null;

    return {
      ui: {
        id: 'ui' as ArchNodeId,
        title: 'React UI Module',
        flowClass: 'cyan' as const,
        description:
          'Configures seeded CPU workloads, selects one of 5 schedulers, and manages persistent Web Worker runs in real time.',
        bullets: [
          `Workload preset: ${simulatorSettings.taskCount} tasks (${simulatorSettings.taskType})`,
          `Worker pool setting: ${simulatorSettings.workers} of ${maxWorkers} logical cores`,
          telemetry.isLive
            ? `Streaming live telemetry (${telemetry.completedCount} postMessage slices)`
            : latestRun
            ? `Stored run history: ${runs.length} recorded experiment${runs.length === 1 ? '' : 's'}`
            : idleNotice,
        ],
        icon: <ReactAtomIcon size={44} />,
      },
      scheduler: {
        id: 'scheduler' as ArchNodeId,
        title: 'Scheduler Module',
        flowClass: 'violet' as const,
        description:
          'Event-driven dispatcher implementing FCFS, Round Robin, SJF, Dynamic Guided Queue, and Work-Stealing deques.',
        bullets: [
          telemetry.isLive
            ? `Live Strategy: ${strategyLabel} (${telemetry.dispatchedCount} dispatches)`
            : `Selected Strategy: ${strategyLabel} (${schedulers.length} registered algorithms)`,
          `Work Steals observed: ${telemetry.stealCount}`,
          hasAnyTelemetry
            ? `Latest makespan: ${lastMakespan !== null ? `${Math.round(lastMakespan)} ms` : 'measuring…'}`
            : idleNotice,
        ],
        icon: <SchedulerCalendarIcon size={44} />,
      },
      workers: {
        id: 'workers' as ArchNodeId,
        title: 'Web Worker Pool',
        flowClass: 'lime' as const,
        description:
          'Real OS-backed module Web Workers warmed up before t0 and executing divisible prime, matrix, and merge-sort slices.',
        bullets: [
          `Pool capacity: ${displayWorkerCount} parallel Web Worker threads`,
          telemetry.isLive
            ? `Active cores right now: ${telemetry.activeWorkerFlags.filter(Boolean).length} lane groups busy`
            : 'Pre-warmed before t0 · terminated cleanly on finish/abort',
          hasAnyTelemetry
            ? `Completed postMessage slices: ${telemetry.completedCount || latestRun?.taskCount || 0}`
            : idleNotice,
        ],
        icon: <GearCogIcon size={38} />,
      },
      metrics: {
        id: 'metrics' as ArchNodeId,
        title: 'Metrics Engine Module',
        flowClass: 'blue' as 'cyan' | 'violet' | 'lime' | 'blue',
        description:
          'Computes true Makespan, Utilization, Throughput, Imbalance Ratio, Speedup, Efficiency, and Karp-Flatt overhead.',
        bullets: [
          latestRun?.speedup
            ? `Last Simulator run: ${latestRun.speedup.toFixed(2)}× speedup (${Math.round((latestRun.efficiency ?? 0) * 100)}% eff.)`
            : problem.speedup
            ? `Problem run: ${problem.speedup.toFixed(2)}× speedup (${problem.beforeImbalance?.toFixed(2)}× → ${problem.afterImbalance?.toFixed(2)}×)`
            : idleNotice,
          latestRun
            ? `Throughput: ${(latestRun.taskCount / Math.max(0.001, latestRun.makespanMs / 1000)).toFixed(1)} tasks/s · Imbalance: ${latestRun.imbalanceRatio.toFixed(2)}×`
            : 'Pure math helpers calibrated against real ms/unit benchmarks',
          `Timer resolution & worker timestamps normalized to shared t0`,
        ],
        icon: <MetricsTrendIcon size={44} />,
      },
    };
  }, [
    displayWorkerCount,
    hasAnyTelemetry,
    latestRun,
    maxWorkers,
    problem.afterImbalance,
    problem.afterMakespanMs,
    problem.beforeImbalance,
    problem.speedup,
    problem.status,
    runs.length,
    schedulers.length,
    simulatorSettings.taskCount,
    simulatorSettings.taskType,
    simulatorSettings.workers,
    strategyLabel,
    telemetry,
  ]);

  const activeDetails = selectedModule ? moduleDetails[selectedModule] : null;

  return (
    <section className="arch-view" aria-label="System Architecture">
      <SectionHeader leading="System" accent="Architecture" />

      <div className="arch-stage">
        {/* Main Horizontal Dataflow Pipeline */}
        <div className="arch-pipeline">
          {/* 1. React UI */}
          <div className="arch-node-slot">
            <HexCrystalCard
              className={`arch-hex ${telemetry.isLive ? 'is-engine-live' : ''}`}
              tone="cyan"
              icon={<ReactAtomIcon size={42} />}
              title="React UI"
              subtitle={`${simulatorSettings.taskCount} tasks · ${simulatorSettings.workers} workers`}
              isSelected={selectedModule === 'ui'}
              onClick={() => setSelectedModule('ui')}
            />
            {selectedModule === 'ui' && <NodeDownStem tone="cyan" />}
          </div>

          {/* Connector 1: React UI -> Scheduler (tasks) */}
          <div className="arch-arrow-block" aria-hidden="true">
            <span
              className={`arch-flow-badge arch-flow-badge--tasks neon-flow-box flow-cyan ${
                telemetry.isLive ? 'is-live-pulse' : ''
              }`}
            >
              {telemetry.isLive ? `tasks · ${telemetry.dispatchedCount}` : 'tasks'}
            </span>
            <svg className="arch-single-arrow" viewBox="0 0 110 26" preserveAspectRatio="none" fill="none">
              <defs>
                <linearGradient id="tasksArrowGrad" x1="0" y1="13" x2="108" y2="13" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38f6ff" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
              <path d="M0 13H94" stroke="url(#tasksArrowGrad)" strokeWidth="4" strokeOpacity="0.45" />
              <path className="workflow-flow-line" d="M0 13H94" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <path className="workflow-flow-line workflow-flow-line--color" d="M0 13H94" stroke="#38f6ff" strokeWidth="4.5" strokeLinecap="round" />
              <polygon className="workflow-arrowhead" points="88,4 109,13 88,22" fill="#7dd3fc" />
            </svg>
          </div>

          {/* 2. Scheduler */}
          <div className="arch-node-slot">
            <HexCrystalCard
              className={`arch-hex ${telemetry.isLive ? 'is-engine-live' : ''}`}
              tone="violet"
              icon={<SchedulerCalendarIcon size={42} />}
              title="Scheduler"
              subtitle={
                telemetry.isLive
                  ? `Live: ${strategyLabel}`
                  : `${strategyLabel} Dispatcher`
              }
              isSelected={selectedModule === 'scheduler'}
              onClick={() => setSelectedModule('scheduler')}
            />
            {selectedModule === 'scheduler' && <NodeDownStem tone="violet" />}
          </div>

          {/* 3. Branching Lines -> Workers -> Converging Lines */}
          <div className="arch-workers-cluster">
            <svg
              className="arch-branch-svg arch-branch-svg--split"
              viewBox="0 0 110 240"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M0 120H30" stroke="#a855f7" strokeWidth="3.6" strokeOpacity="0.5" />
              <path d="M30 120V30C30 23 35 20 42 20H100" stroke="#38f6ff" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
              <path d="M30 120V80C30 74 35 71 42 71H100" stroke="#e879f9" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
              <path d="M30 120V122C30 124 35 125 42 125H100" stroke="#84ff2e" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
              <path d="M30 120V208C30 214 35 218 42 218H100" stroke="#fb923c" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />

              <path className="workflow-branch-flow" d="M0 120H30V30C30 23 35 20 42 20H100" stroke="#38f6ff" strokeWidth="2.8" fill="none" />
              <path className="workflow-branch-flow workflow-branch-flow--d1" d="M0 120H30V80C30 74 35 71 42 71H100" stroke="#f43fff" strokeWidth="2.8" fill="none" />
              <path className="workflow-branch-flow workflow-branch-flow--d2" d="M0 120H30V122C30 124 35 125 42 125H100" stroke="#84ff2e" strokeWidth="2.8" fill="none" />
              <path className="workflow-branch-flow workflow-branch-flow--d3" d="M0 120H30V208C30 214 35 218 42 218H100" stroke="#fb923c" strokeWidth="2.8" fill="none" />

              <polygon className="workflow-arrowhead" points="96,14 109,20 96,26" fill="#38f6ff" />
              <polygon className="workflow-arrowhead" points="96,65 109,71 96,77" fill="#f43fff" />
              <polygon className="workflow-arrowhead" points="96,119 109,125 96,131" fill="#84ff2e" />
              <polygon className="workflow-arrowhead" points="96,212 109,218 96,224" fill="#fb923c" />
            </svg>

            {/* Worker Pills Column */}
            <div className="arch-workers-slot">
              <div className="arch-workers-list" role="group" aria-label="Worker Nodes">
                {workerNodes.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`worker-pill neon-flow-box flow-${w.tone} worker-pill--${w.tone} ${
                      selectedModule === 'workers' ? 'is-selected' : ''
                    } ${w.active ? 'is-live-pulse' : ''}`}
                    onClick={() => setSelectedModule('workers')}
                  >
                    <span className="worker-pill-icon">
                      <GearCogIcon size={18} />
                    </span>
                    <span className="worker-pill-label">{w.label}</span>
                  </button>
                ))}

                <div className="worker-ellipsis" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>

                <button
                  type="button"
                  className={`worker-pill neon-flow-box flow-amber worker-pill--amber ${
                    selectedModule === 'workers' ? 'is-selected' : ''
                  } ${telemetry.activeWorkerFlags[3] ? 'is-live-pulse' : ''}`}
                  onClick={() => setSelectedModule('workers')}
                >
                  <span className="worker-pill-icon">
                    <GearCogIcon size={18} />
                  </span>
                  <span className="worker-pill-label">Worker {displayWorkerCount}</span>
                </button>
              </div>
              {selectedModule === 'workers' && <NodeDownStem tone="lime" />}
            </div>

            {/* Merge Lines SVG */}
            <div className="arch-merge-wrap">
              <div className="postmessage-callout" aria-hidden="true">
                <span
                  className={`arch-flow-badge arch-flow-badge--post neon-flow-box flow-cyan ${
                    telemetry.isLive ? 'is-live-pulse' : ''
                  }`}
                >
                  {telemetry.isLive ? (
                    <>
                      postMessage
                      <br />
                      {telemetry.completedCount} results
                    </>
                  ) : (
                    <>
                      results via
                      <br />
                      postMessage
                    </>
                  )}
                </span>
                <span className="postmessage-stem" />
              </div>

              <svg
                className="arch-branch-svg arch-branch-svg--merge"
                viewBox="0 0 130 240"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="mergeOutGrad" x1="64" y1="120" x2="128" y2="120" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#38f6ff" />
                    <stop offset="100%" stopColor="#e879f9" />
                  </linearGradient>
                </defs>
                <path d="M0 20H52C60 20 64 24 64 32V120" stroke="#38f6ff" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
                <path d="M0 71H52C60 71 64 75 64 82V120" stroke="#e879f9" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
                <path d="M0 125H52C60 125 64 123 64 120" stroke="#84ff2e" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
                <path d="M0 218H52C60 218 64 213 64 206V120" stroke="#fb923c" strokeWidth="2.4" strokeOpacity="0.38" fill="none" />
                <path d="M64 120H116" stroke="url(#mergeOutGrad)" strokeWidth="4.4" strokeOpacity="0.45" />

                <path className="workflow-branch-flow" d="M0 20H52C60 20 64 24 64 32V120H116" stroke="#38f6ff" strokeWidth="2.8" fill="none" />
                <path className="workflow-branch-flow workflow-branch-flow--d1" d="M0 71H52C60 71 64 75 64 82V120H116" stroke="#f43fff" strokeWidth="2.8" fill="none" />
                <path className="workflow-branch-flow workflow-branch-flow--d2" d="M0 125H52C60 125 64 123 64 120H116" stroke="#84ff2e" strokeWidth="2.8" fill="none" />
                <path className="workflow-branch-flow workflow-branch-flow--d3" d="M0 218H52C60 218 64 213 64 206V120H116" stroke="#fb923c" strokeWidth="2.8" fill="none" />
                <path className="workflow-flow-line" d="M64 120H116" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />

                <polygon className="workflow-arrowhead" points="110,111 129,120 110,129" fill="#e9d5ff" />
              </svg>
            </div>
          </div>

          {/* 4. Metrics Engine */}
          <div className="arch-node-slot">
            <HexCrystalCard
              className={`arch-hex ${telemetry.isLive ? 'is-engine-live' : ''}`}
              tone="blue"
              icon={<MetricsTrendIcon size={42} />}
              title="Metrics Engine"
              subtitle={
                latestRun?.speedup
                  ? `${latestRun.speedup.toFixed(2)}× Speedup · ${Math.round(latestRun.makespanMs)}ms`
                  : 'Analyze & Visualize Performance'
              }
              isSelected={selectedModule === 'metrics'}
              onClick={() => setSelectedModule('metrics')}
            />
            {selectedModule === 'metrics' && <NodeDownStem tone="blue" />}
          </div>
        </div>

        {/* Bottom Area: Detail Module Card aligned directly beneath whichever module is active */}
        <div className={`arch-bottom-row arch-bottom-row--${selectedModule ?? 'none'}`}>
          <div className="arch-detail-slot">
            {activeDetails ? (
              <aside
                className={`module-detail-card neon-border-card flow-${activeDetails.flowClass === 'blue' ? 'cyan' : activeDetails.flowClass}`}
                aria-label={activeDetails.title}
              >
                <div className="module-detail-header">
                  <div className="module-detail-title-group">
                    <span className={`module-dot-badge module-dot-badge--${activeDetails.flowClass}`} aria-hidden="true" />
                    <h2 className="module-detail-title">{activeDetails.title}</h2>
                  </div>
                  <button
                    type="button"
                    className="module-close-btn"
                    onClick={() => setSelectedModule(null)}
                    aria-label="Close module details"
                  >
                    &times;
                  </button>
                </div>

                <div className="module-detail-divider" />

                <div className="module-detail-body">
                  <div className="module-detail-icon">{activeDetails.icon}</div>
                  <p className="module-detail-desc">{activeDetails.description}</p>
                </div>

                <ul className="module-detail-list">
                  {activeDetails.bullets.map((bullet) => (
                    <li key={bullet} className="module-detail-bullet">
                      <CheckCircleIcon size={17} />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </aside>
            ) : (
              <button
                type="button"
                className="module-reopen-hint neon-flow-box flow-violet"
                onClick={() => setSelectedModule('scheduler')}
              >
                Select any architecture node to inspect module details
              </button>
            )}
          </div>

          <div className="arch-floor-pedestal" aria-hidden="true">
            <div className="arch-pedestal-ring arch-pedestal-ring--outer" />
            <div className="arch-pedestal-ring arch-pedestal-ring--inner" />
          </div>
        </div>
      </div>
    </section>
  );
};

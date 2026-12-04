import React, { useMemo, useState } from 'react';
import { computeThroughput, computeUtilization } from '../engine/metrics';
import {
  pauseSimulatorRun,
  resetSimulatorRun,
  resumeSimulatorRun,
  startSimulatorRun,
} from '../engine/simulatorRunner';
import type { ExecutionSegment, SchedulerId, WorkloadType } from '../engine/types';
import { useSystemStore } from '../store/useSystemStore';
import './SimulatorView.css';

const LANE_TONES: Array<'cyan' | 'magenta' | 'violet' | 'lime'> = [
  'cyan',
  'magenta',
  'violet',
  'lime',
];

const KIND_TO_TONE: Record<ExecutionSegment['kind'], 'cyan' | 'magenta' | 'violet'> = {
  prime: 'cyan',
  matrix: 'magenta',
  sort: 'violet',
};

const CubeSvg: React.FC<{ color: string }> = ({ color }) => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <polygon points="16,3 28,9.5 16,16 4,9.5" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.6" />
    <polygon points="4,9.5 16,16 16,29 4,22.5" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="1.6" />
    <polygon points="28,9.5 16,16 16,29 28,22.5" fill={color} fillOpacity="0.52" stroke={color} strokeWidth="1.6" />
  </svg>
);

const SmallCpuBadge: React.FC<{ tone: 'cyan' | 'magenta' | 'violet' | 'lime' }> = ({ tone }) => {
  const colorMap = {
    cyan: '#38f6ff',
    magenta: '#f43fff',
    violet: '#a855f7',
    lime: '#84ff2e',
  };
  const stroke = colorMap[tone];
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 2v3M12 2v3M15 2v3M9 19v3M12 19v3M15 19v3M2 9h3M2 12h3M2 15h3M19 9h3M19 12h3M19 15h3"
        stroke={stroke}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <rect x="6" y="6" width="12" height="12" rx="2.5" stroke={stroke} strokeWidth="1.7" fill="rgba(8,15,38,0.85)" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="1" stroke={stroke} strokeWidth="1.3" />
    </svg>
  );
};

function formatClock(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const rem = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

function formatAxisTick(ms: number): string {
  if (ms === 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const SimulatorView: React.FC = () => {
  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const schedulers = useSystemStore((s) => s.schedulers);
  const settings = useSystemStore((s) => s.simulatorSettings);
  const live = useSystemStore((s) => s.simulatorLive);
  const setSimulatorSettings = useSystemStore((s) => s.setSimulatorSettings);

  const [hoveredSegment, setHoveredSegment] = useState<ExecutionSegment | null>(null);

  const workerCount = Math.max(1, Math.min(maxWorkers, settings.workers));
  const isRunning = live.status === 'running';
  const isPaused = live.status === 'paused';
  const isBusy = isRunning || isPaused;

  const utilization = useMemo(() => {
    const busy = Array.from({ length: workerCount }, (_, i) => live.perWorkerBusyMs[i] ?? 0);
    return computeUtilization(busy, live.activeElapsedMs);
  }, [live.activeElapsedMs, live.perWorkerBusyMs, workerCount]);

  const segmentsByWorker = useMemo(() => {
    const map: ExecutionSegment[][] = Array.from({ length: workerCount }, () => []);
    for (const seg of live.segments) {
      if (seg.workerId >= 0 && seg.workerId < workerCount) {
        map[seg.workerId].push(seg);
      }
    }
    return map;
  }, [live.segments, workerCount]);

  const maxSegEndMs = useMemo(() => {
    let maxEnd = live.activeElapsedMs;
    for (const seg of live.segments) {
      if (seg.endMs > maxEnd) maxEnd = seg.endMs;
    }
    return Math.max(200, maxEnd);
  }, [live.activeElapsedMs, live.segments]);

  const throughput = useMemo(
    () =>
      live.status === 'idle'
        ? '0.0'
        : computeThroughput(live.doneCount, live.activeElapsedMs).toFixed(1),
    [live.activeElapsedMs, live.doneCount, live.status]
  );

  const pendingDisplay = live.status === 'idle' ? 0 : live.pendingCount;
  const runningDisplay = live.status === 'idle' ? 0 : live.runningCount;
  const doneDisplay = live.status === 'idle' ? 0 : live.doneCount;
  const totalDisplay = live.status === 'idle' ? settings.taskCount : live.totalCount || settings.taskCount;

  const compactRows = workerCount > 8;
  const axisTicks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((frac) =>
    formatAxisTick(maxSegEndMs * frac)
  );

  return (
    <section className="sim-screen" aria-label="Parallel Computing Simulator">
      {/* Top 3 Status Summary Cards */}
      <div className="sim-top-pills">
        <div className="sim-stat-pill neon-flow-box flow-cyan">
          <CubeSvg color="#38f6ff" />
          <div className="sim-stat-copy">
            <span className="sim-stat-label">Pending</span>
            <span className="sim-stat-value">
              <strong>{pendingDisplay}</strong> Tasks
            </span>
          </div>
        </div>

        <div className="sim-stat-pill neon-flow-box flow-violet">
          <CubeSvg color="#c084fc" />
          <div className="sim-stat-copy">
            <span className="sim-stat-label">Running</span>
            <span className="sim-stat-value">
              <strong>{runningDisplay}</strong> Tasks
            </span>
          </div>
        </div>

        <div className="sim-stat-pill neon-flow-box flow-lime">
          <CubeSvg color="#84ff2e" />
          <div className="sim-stat-copy">
            <span className="sim-stat-label">Done</span>
            <span className="sim-stat-value">
              <strong>{doneDisplay}</strong> Tasks
            </span>
          </div>
        </div>
      </div>

      {/* Main 3-Column Simulator Body */}
      <div className="sim-main-grid">
        {/* Left: Simulation Controls */}
        <aside className="sim-panel neon-border-card flow-cyan sim-controls-panel">
          <div className="sim-panel-header">
            <span className="sim-panel-icon sim-panel-icon--cyan">&#9881;</span>
            <h2 className="sim-panel-title">Simulation Controls</h2>
          </div>

          <div className="sim-control-group">
            <div className="sim-control-label-row">
              <span>Number of Tasks</span>
              <strong>{settings.taskCount}</strong>
            </div>
            <input
              type="range"
              min={20}
              max={500}
              step={10}
              disabled={isBusy}
              value={settings.taskCount}
              onChange={(e) => setSimulatorSettings({ taskCount: Number(e.target.value) })}
              className="sim-slider sim-slider--cyan"
              aria-label="Number of Tasks"
            />
          </div>

          <label className="sim-control-group">
            <span className="sim-control-label">Task Type:</span>
            <select
              className="sim-select"
              disabled={isBusy}
              value={settings.taskType}
              onChange={(e) => setSimulatorSettings({ taskType: e.target.value as WorkloadType })}
            >
              <option value="mixed">Mixed (Prime / Matrix / Sort)</option>
              <option value="heavy">Heavy CPU</option>
              <option value="light">Light CPU</option>
              <option value="unbalanced">Unbalanced (Skewed)</option>
            </select>
          </label>

          <div className="sim-control-group">
            <div className="sim-control-label-row">
              <span>Workers:</span>
              <strong>{workerCount}</strong>
            </div>
            <input
              type="range"
              min={1}
              max={maxWorkers}
              step={1}
              disabled={isBusy}
              value={workerCount}
              onChange={(e) => setSimulatorSettings({ workers: Number(e.target.value) })}
              className="sim-slider sim-slider--gradient"
              aria-label="Workers"
            />
          </div>

          <label className="sim-control-group">
            <span className="sim-control-label">Algorithm:</span>
            <select
              className="sim-select"
              disabled={isBusy}
              value={settings.algorithm}
              onChange={(e) => setSimulatorSettings({ algorithm: e.target.value as SchedulerId })}
            >
              {schedulers.map((sched) => (
                <option key={sched.id} value={sched.id}>
                  {sched.name}
                </option>
              ))}
            </select>
          </label>

          {live.scaledDownNote && (
            <p className="sim-scale-note">{live.scaledDownNote}</p>
          )}
          {live.error && (
            <p className="sim-scale-note sim-scale-note--error">{live.error}</p>
          )}

          <div className="sim-action-buttons">
            <button
              type="button"
              disabled={isBusy}
              className={`sim-ctrl-btn sim-ctrl-btn--start ${isRunning ? 'is-active' : ''}`}
              onClick={() => void startSimulatorRun()}
            >
              <span>&#9654;</span>
              <span>{isRunning ? 'Running' : 'Start'}</span>
            </button>

            <button
              type="button"
              disabled={!isBusy}
              className="sim-ctrl-btn sim-ctrl-btn--pause"
              onClick={() => {
                if (isPaused) {
                  resumeSimulatorRun();
                } else {
                  pauseSimulatorRun();
                }
              }}
            >
              <span>{isPaused ? '\u25B6' : '\u275A\u275A'}</span>
              <span>{isPaused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              className="sim-ctrl-btn sim-ctrl-btn--reset"
              onClick={resetSimulatorRun}
            >
              <span>&#8634;</span>
              <span>Reset</span>
            </button>
          </div>
        </aside>

        {/* Center: Live Gantt Chart */}
        <section className="sim-panel neon-border-card flow-violet sim-gantt-panel" aria-label="Live Gantt Chart">
          <div className="sim-gantt-header">
            <div className="sim-panel-header">
              <span className="sim-panel-icon sim-panel-icon--cyan">&#9641;</span>
              <h2 className="sim-panel-title">Live Gantt Chart</h2>
            </div>

            <div className="sim-gantt-legend">
              <span><i className="legend-dot legend-dot--cyan" /> Prime</span>
              <span><i className="legend-dot legend-dot--magenta" /> Matrix</span>
              <span><i className="legend-dot legend-dot--violet" /> Sort</span>
              <span><i className="legend-dot legend-dot--lime" /> Stolen</span>
            </div>
          </div>

          <div className={`sim-gantt-body ${compactRows ? 'sim-gantt-body--compact' : ''}`}>
            {live.status === 'idle' && live.segments.length === 0 ? (
              <div className="sim-empty-gantt">
                <span>No run yet &mdash; press Start</span>
                <small>
                  Real Web Workers will execute {settings.taskCount} seeded {settings.taskType} tasks across {workerCount} CPU worker{workerCount === 1 ? '' : 's'}.
                </small>
              </div>
            ) : (
              segmentsByWorker.map((segs, wIdx) => {
                const iconTone = LANE_TONES[wIdx % LANE_TONES.length];
                return (
                  <div key={wIdx} className={`gantt-row ${compactRows ? 'gantt-row--compact' : ''}`}>
                    <div className="gantt-cpu-label">
                      <SmallCpuBadge tone={iconTone} />
                      <span>CPU {wIdx + 1}</span>
                    </div>
                    <div className="gantt-track">
                      {segs.map((seg, sIdx) => {
                        const leftPct = Math.max(0, (seg.startMs / maxSegEndMs) * 100);
                        const widthPct = Math.max(
                          0.65,
                          ((seg.endMs - seg.startMs) / maxSegEndMs) * 100
                        );
                        const tone = seg.stolen ? 'lime' : KIND_TO_TONE[seg.kind];
                        const durMs = Math.max(0, seg.endMs - seg.startMs);
                        const tip = `Task #${seg.taskId} · ${seg.kind}${
                          seg.stolen ? ' (stolen)' : ''
                        } · ${seg.totalTaskUnits} units · CPU ${seg.workerId + 1} · ${seg.startMs.toFixed(
                          1
                        )}–${seg.endMs.toFixed(1)} ms (${durMs.toFixed(1)} ms)`;
                        return (
                          <span
                            key={`${seg.taskId}-${seg.sliceIndex}-${sIdx}`}
                            className={`gantt-block gantt-block--${tone} ${
                              seg.sliceIndex > 0 ? 'gantt-block--slice' : ''
                            }`}
                            style={{
                              left: `${leftPct}%`,
                              width: `${Math.min(100 - leftPct, widthPct)}%`,
                            }}
                            title={tip}
                            onMouseEnter={() => setHoveredSegment(seg)}
                            onMouseLeave={() => setHoveredSegment(null)}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {hoveredSegment ? (
            <div className="gantt-hover-readout">
              Task #{hoveredSegment.taskId} &bull; {hoveredSegment.kind}
              {hoveredSegment.stolen ? ' (stolen)' : ''} &bull; {hoveredSegment.totalTaskUnits}u &bull; CPU{' '}
              {hoveredSegment.workerId + 1} &bull; {hoveredSegment.startMs.toFixed(1)}&ndash;
              {hoveredSegment.endMs.toFixed(1)} ms (
              {(hoveredSegment.endMs - hoveredSegment.startMs).toFixed(1)} ms)
            </div>
          ) : live.latestSummary ? (
            <div className="gantt-hover-readout gantt-hover-readout--summary">
              {live.latestSummary.speedup !== null && (
                <span>
                  Speedup: <strong>{live.latestSummary.speedup.toFixed(2)}&times;</strong>
                  {live.latestSummary.seqMethod === 'extrapolated' ? ' (est.)' : ''}
                </span>
              )}
              {live.latestSummary.efficiency !== null && (
                <span>
                  Efficiency: <strong>{Math.round(live.latestSummary.efficiency * 100)}%</strong>
                </span>
              )}
              <span>
                Imbalance: <strong>{live.latestSummary.imbalanceRatio.toFixed(2)}&times;</strong>
              </span>
            </div>
          ) : null}

          <div className="gantt-axis">
            {axisTicks.map((tick, idx) => (
              <span key={idx}>{tick}</span>
            ))}
          </div>
        </section>

        {/* Right: CPU Utilization Donut Rings */}
        <aside className="sim-panel neon-border-card flow-cyan sim-util-panel" aria-label="CPU Utilization">
          <div className="sim-panel-header">
            <span className="sim-panel-icon sim-panel-icon--cyan">&#9684;</span>
            <h2 className="sim-panel-title">CPU Utilization</h2>
          </div>

          <div className={`util-rings-grid ${compactRows ? 'util-rings-grid--compact' : ''}`}>
            {utilization.perWorkerPct.map((pct, idx) => {
              const tone = LANE_TONES[idx % LANE_TONES.length];
              const colorMap = {
                cyan: '#38f6ff',
                magenta: '#f43fff',
                violet: '#a855f7',
                lime: '#84ff2e',
              };
              const stroke = colorMap[tone];
              const radius = 24;
              const circumference = 2 * Math.PI * radius;
              const roundedPct = live.status === 'idle' ? 0 : Math.round(pct);
              const offset = circumference - (roundedPct / 100) * circumference;

              return (
                <div key={idx} className="util-ring-card">
                  <span className="util-ring-name">CPU {idx + 1}</span>
                  <div className="util-ring-wrap">
                    <svg width="60" height="60" viewBox="0 0 60 60">
                      <circle
                        cx="30"
                        cy="30"
                        r={radius}
                        fill="none"
                        stroke="rgba(30, 41, 75, 0.85)"
                        strokeWidth="5"
                      />
                      <circle
                        cx="30"
                        cy="30"
                        r={radius}
                        fill="none"
                        stroke={stroke}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={offset}
                        transform="rotate(-90 30 30)"
                        style={{ filter: `drop-shadow(0 0 6px ${stroke})` }}
                      />
                    </svg>
                    <span className="util-ring-pct">{roundedPct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Bottom 3 Metrics Pills */}
      <div className="sim-bottom-pills">
        <div className="sim-footer-pill neon-flow-box flow-cyan">
          <span className="sim-footer-icon">&#9201;</span>
          <div>
            <span className="sim-stat-label">Elapsed Time</span>
            <strong className="sim-footer-val">{formatClock(live.activeElapsedMs)}</strong>
          </div>
        </div>

        <div className="sim-footer-pill neon-flow-box flow-violet">
          <span className="sim-footer-icon">&#9200;</span>
          <div>
            <span className="sim-stat-label">Throughput</span>
            <strong className="sim-footer-val">
              {throughput} <small>tasks/sec</small>
            </strong>
          </div>
        </div>

        <div className="sim-footer-pill neon-flow-box flow-cyan">
          <span className="sim-footer-icon">&#9873;</span>
          <div>
            <span className="sim-stat-label">Tasks Completed</span>
            <strong className="sim-footer-val">
              {doneDisplay} / {totalDisplay}
            </strong>
          </div>
        </div>
      </div>
    </section>
  );
};

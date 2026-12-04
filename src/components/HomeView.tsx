import React, { useEffect, useRef, useState } from 'react';
import { ALGORITHM_COUNT } from '../engine/schedulers';
import { useSystemStore } from '../store/useSystemStore';
import { CrystalCore } from './CrystalCore';
import {
  BoltIcon,
  CheckCircleIcon,
  ChevronGroup,
  CpuCoresIcon,
  LayersIcon,
  PlayCircleIcon,
  RetryIcon,
  ScaleIcon,
  StarIcon,
  WarningCircleIcon,
} from './Icons';
import './HomeView.css';

interface FeatureCheckItem {
  id: string;
  label: string;
  detail: string;
  ok: boolean;
  reason: string;
}

export const HomeView: React.FC = () => {
  const systemInfo = useSystemStore((s) => s.systemInfo);
  const detectionStatus = useSystemStore((s) => s.detectionStatus);
  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const calibration = useSystemStore((s) => s.calibration);
  const schedulers = useSystemStore((s) => s.schedulers);
  const runSystemDetection = useSystemStore((s) => s.runSystemDetection);
  const runCalibration = useSystemStore((s) => s.runCalibration);
  const setCalibration = useSystemStore((s) => s.setCalibration);
  const setMaxWorkers = useSystemStore((s) => s.setMaxWorkers);
  const setActiveTab = useSystemStore((s) => s.setActiveTab);

  // Animated count-up state for Detected Cores (runs once on load)
  const [displayedCores, setDisplayedCores] = useState<number | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const countAnimatedRef = useRef(false);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Run hardware detection once on mount, then trigger real Web Worker calibration (StrictMode-safe)
  useEffect(() => {
    let info = useSystemStore.getState().systemInfo;
    if (!info) {
      info = runSystemDetection();
    }

    // Use a micro-timer so React StrictMode's instant double-mount cancels safely before spawning workers
    const timerId = window.setTimeout(() => {
      const state = useSystemStore.getState();
      if (state.calibration.status === 'idle' && state.systemInfo?.workersSupported) {
        const controller = new AbortController();
        activeAbortRef.current = controller;
        void runCalibration(controller.signal);
      }
    }, 30);

    return () => {
      window.clearTimeout(timerId);
      if (activeAbortRef.current) {
        activeAbortRef.current.abort();
        activeAbortRef.current = null;
        // If aborted mid-run before completion, reset status to idle so returning to Home can complete it
        if (useSystemStore.getState().calibration.status === 'running') {
          setCalibration({
            ...useSystemStore.getState().calibration,
            status: 'idle',
          });
        }
      }
    };
  }, [runSystemDetection, runCalibration, setCalibration]);

  // Animate Detected Cores count-up once when logicalCores becomes available
  useEffect(() => {
    if (!systemInfo) return;
    const target = systemInfo.logicalCores;

    if (countAnimatedRef.current) {
      setDisplayedCores(target);
      return;
    }
    countAnimatedRef.current = true;

    if (!systemInfo.requestAnimationFrameSupported || target <= 1) {
      setDisplayedCores(target);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    const duration = 520;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedCores(Math.max(1, Math.round(eased * target)));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [systemInfo]);

  const handleRetryCalibration = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortRef.current = controller;
    void runCalibration(controller.signal);
  };

  const handleLaunchSimulator = () => {
    if (!systemInfo) return;
    if (!systemInfo.workersSupported) {
      setLaunchError('Web Workers are not supported in this browser. Parallel simulation cannot start.');
      return;
    }
    setLaunchError(null);
    setMaxWorkers(systemInfo.logicalCores);
    setCalibration(calibration);
    setActiveTab('simulator');
  };

  const algorithmCount = schedulers.length || ALGORITHM_COUNT;
  const isDetecting = detectionStatus === 'idle' || detectionStatus === 'detecting';
  const coresReady = systemInfo !== null;

  // Live subtitles for left capability cards (preserve original text while loading)
  const schedulingSubtitle =
    algorithmCount > 0 ? `${algorithmCount} algorithms available` : 'Smart & Efficient';
  const balancingSubtitle = coresReady ? `${maxWorkers} workers ready` : 'Optimal Resource Use';
  const performanceSubtitle =
    calibration.status === 'done' && calibration.bestSpeedup && calibration.bestWorkerCount
      ? `Best speedup: ${calibration.bestSpeedup}x on ${calibration.bestWorkerCount} workers`
      : 'Faster Execution';

  const pillars = [
    {
      id: 'scheduling',
      title: 'Task Scheduling',
      subtitle: schedulingSubtitle,
      variant: 'cyan' as const,
      targetTab: 'architecture' as const,
      Icon: LayersIcon,
    },
    {
      id: 'balancing',
      title: 'Load Balancing',
      subtitle: balancingSubtitle,
      variant: 'purple' as const,
      targetTab: 'simulator' as const,
      Icon: ScaleIcon,
    },
    {
      id: 'performance',
      title: 'High Performance',
      subtitle: performanceSubtitle,
      variant: 'cyan' as const,
      targetTab: 'results' as const,
      Icon: BoltIcon,
    },
  ];

  // Real capability checks for the System Features checklist
  const featureChecks: FeatureCheckItem[] = [
    {
      id: 'multi-algo',
      label: 'Multi-Algorithm Support',
      detail: `${algorithmCount} algorithms`,
      ok: algorithmCount >= 2,
      reason: 'Requires at least 2 scheduling algorithms registered.',
    },
    {
      id: 'realtime-vis',
      label: 'Real-Time Visualization',
      detail: '',
      ok: Boolean(systemInfo?.requestAnimationFrameSupported && systemInfo?.workersSupported),
      reason: !systemInfo
        ? 'Checking browser visualization capabilities...'
        : 'Requires both requestAnimationFrame and Web Workers support.',
    },
    {
      id: 'perf-metrics',
      label: 'Performance Metrics',
      detail:
        systemInfo?.timerResolutionMs !== null && systemInfo?.timerResolutionMs !== undefined
          ? `${systemInfo.timerResolutionMs}ms timer`
          : '',
      ok: Boolean(systemInfo?.performanceNowSupported && systemInfo?.timerResolutionMs !== null),
      reason: 'Requires high-resolution performance.now() timer API.',
    },
    {
      id: 'scalable-arch',
      label: 'Scalable Architecture',
      detail: coresReady ? `up to ${maxWorkers} workers` : '',
      ok: Boolean(systemInfo && systemInfo.logicalCores > 1),
      reason: 'Multi-core scaling requires more than 1 logical CPU core.',
    },
  ];

  // Calibration status badge text
  const renderCalibrationStatus = () => {
    if (!coresReady || calibration.status === 'idle') {
      return <span className="calib-status-text">Initializing worker pool...</span>;
    }
    if (!systemInfo.workersSupported) {
      return (
        <span className="calib-status-text is-warn">
          Workers unsupported in this browser
        </span>
      );
    }
    if (calibration.status === 'running') {
      return (
        <span className="calib-status-text is-running">
          <span className="calib-dot" aria-hidden="true" />
          Calibrating...
        </span>
      );
    }
    if (calibration.status === 'error') {
      return (
        <span className="calib-status-text is-warn">
          Calibration failed
          <button
            type="button"
            className="calib-retry-btn"
            onClick={handleRetryCalibration}
            title="Retry Web Worker calibration"
            aria-label="Retry calibration"
          >
            <RetryIcon size={12} />
          </button>
        </span>
      );
    }
    return (
      <span className="calib-status-text is-done">
        Calibrated: best speedup {calibration.bestSpeedup}x @ {calibration.bestWorkerCount} workers
        <button
          type="button"
          className="calib-retry-btn"
          onClick={handleRetryCalibration}
          title="Re-run real multi-core calibration"
          aria-label="Re-run calibration"
        >
          <RetryIcon size={12} />
        </button>
      </span>
    );
  };

  return (
    <section className="home-view" aria-label="PDSLB Overview">
      {/* Hero Title Block */}
      <div className="hero-header">
        <h1 className="hero-title">
          <span className="hero-title-line">Parallel Task Scheduling &amp;</span>
          <span className="hero-title-line">
            Load Balancing <span className="hero-title-accent">System</span>
          </span>
        </h1>

        <div className="hero-subtitle-row">
          <span className="hero-subtitle-line hero-subtitle-line--left" aria-hidden="true" />
          <p className="hero-subtitle">CS-424 Parallel and Distributed Computing</p>
          <span className="hero-subtitle-line hero-subtitle-line--right" aria-hidden="true" />
        </div>
      </div>

      {/* Main Three-Column Stage */}
      <div className="home-stage">
        {/* Left Feature Stack Panel */}
        <aside className="feature-stack-panel neon-border-card flow-cyan" aria-label="Core Capabilities">
          <span className="panel-corner-accent" aria-hidden="true" />
          <div className="feature-stack-list">
            {pillars.map(({ id, title, subtitle, variant, targetTab, Icon }) => (
              <button
                key={id}
                type="button"
                className={`feature-subcard feature-subcard--${variant}`}
                onClick={() => setActiveTab(targetTab)}
              >
                <span className={`feature-icon-tile feature-icon-tile--${variant}`}>
                  <Icon size={25} />
                </span>
                <span className="feature-subcard-copy">
                  <span className="feature-subcard-title">{title}</span>
                  <span className="feature-subcard-subtitle">{subtitle}</span>
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Center Glowing Crystal */}
        <div className="home-center-visual">
          <CrystalCore />
        </div>

        {/* Right Info Stack */}
        <aside className="right-info-stack" aria-label="System Status and Features">
          {/* Detected Cores Card */}
          <div className="cores-card neon-border-card flow-cyan">
            <div className="cores-card-icon">
              <CpuCoresIcon size={54} />
            </div>
            <div className="cores-card-body">
              <span className="cores-card-label">
                Detected Cores:{' '}
                {systemInfo?.coresEstimated && (
                  <span className="cores-estimated-tag">(estimated)</span>
                )}
              </span>
              <span className="cores-card-value">
                {displayedCores !== null ? displayedCores : '...'}
              </span>
              <div className="calib-status-line" aria-live="polite">
                {renderCalibrationStatus()}
              </div>
            </div>
          </div>

          {/* System Features Card */}
          <div className="features-card neon-border-card flow-violet">
            <div className="features-card-header">
              <StarIcon size={17} className="features-star-icon" />
              <h2 className="features-card-title">System Features</h2>
            </div>
            <div className="features-card-divider" aria-hidden="true" />
            <ul className="features-list">
              {featureChecks.map((item) => (
                <li
                  key={item.id}
                  className={`features-list-item ${!coresReady ? '' : item.ok ? '' : 'is-warning'}`}
                  title={item.ok ? item.detail || item.label : item.reason}
                >
                  {!coresReady || item.ok ? (
                    <CheckCircleIcon size={18} className="features-check-icon" />
                  ) : (
                    <WarningCircleIcon size={18} className="features-warn-icon" />
                  )}
                  <span className="features-item-text">
                    {item.label}
                    {item.ok && item.detail ? (
                      <span className="features-item-meta"> ({item.detail})</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Bottom Launch Simulator CTA */}
      <div className="launch-cta-col">
        <div className="launch-cta-row">
          <ChevronGroup direction="right" className="launch-chevrons" />
          <div className="launch-btn-glow-wrap">
            <button
              type="button"
              className="launch-btn-shell"
              onClick={handleLaunchSimulator}
              disabled={isDetecting}
              aria-busy={isDetecting}
            >
              <span className="launch-btn-inner">
                {isDetecting ? (
                  <span className="launch-spinner" aria-hidden="true" />
                ) : (
                  <PlayCircleIcon size={24} className="launch-btn-play" />
                )}
                <span className="launch-btn-text">
                  {isDetecting ? 'Detecting System...' : 'Launch Simulator'}
                </span>
              </span>
            </button>
          </div>
          <ChevronGroup direction="left" className="launch-chevrons" />
        </div>

        {launchError && (
          <p className="launch-error-msg" role="alert">
            {launchError}
          </p>
        )}
      </div>
    </section>
  );
};

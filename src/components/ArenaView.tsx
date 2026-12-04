import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeImbalanceRatio, computeMedianAndIqr } from '../engine/metrics';
import { runScheduled } from '../engine/runWorkload';
import { SCHEDULERS } from '../engine/schedulers';
import type {
  ArenaAlgorithmResult,
  ArenaPreset,
  ArenaPresetCacheEntry,
  RunResult,
  SchedulerId,
  WorkloadType,
} from '../engine/types';
import { calibrateUnitCosts, generateWorkload } from '../engine/workload';
import { useSystemStore } from '../store/useSystemStore';
import {
  BoltIcon,
  CpuBrandIcon,
  LayersIcon,
  NavResultsIcon,
  RocketIcon,
  ScaleIcon,
} from './Icons';
import './ArenaView.css';

type SegTone = 'cyan' | 'violet' | 'magenta' | 'lime' | 'amber' | 'empty';

const PRESET_KEYS: ArenaPreset[] = ['unbalanced', 'balanced', 'mixed', 'extreme'];

const PRESET_LABELS: Record<ArenaPreset, string> = {
  unbalanced: 'Unbalanced Workload',
  balanced: 'Balanced Workload',
  mixed: 'Mixed Workload',
  extreme: 'Extreme Skew',
};

const PRESET_TO_WORKLOAD: Record<ArenaPreset, WorkloadType> = {
  balanced: 'balanced',
  mixed: 'mixed',
  unbalanced: 'unbalanced',
  extreme: 'extreme',
};

const PRESET_SEEDS: Record<ArenaPreset, number> = {
  balanced: 42411,
  mixed: 42422,
  unbalanced: 42433,
  extreme: 42444,
};

const ALGO_BASE_TONES: Record<SchedulerId, 'cyan' | 'magenta' | 'lime' | 'amber'> = {
  fcfs: 'cyan',
  'round-robin': 'magenta',
  sjf: 'lime',
  'dynamic-queue': 'amber',
  'work-stealing': 'cyan',
};

const RacerIcon: React.FC<{ id: SchedulerId }> = ({ id }) => {
  switch (id) {
    case 'fcfs':
      return (
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <circle cx="14" cy="15" r="9" stroke="#38f6ff" strokeWidth="2" />
          <path d="M11 4h6M14 15V10.5M14 15l3.2 2" stroke="#38f6ff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'round-robin':
      return (
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path d="M7.5 11.5A7.2 7.2 0 0 1 19.8 8.5" stroke="#e879f9" strokeWidth="2.3" strokeLinecap="round" />
          <polygon points="21.5,11 21,5.5 16.5,8.5" fill="#e879f9" />
          <path d="M20.5 16.5A7.2 7.2 0 0 1 8.2 19.5" stroke="#c084fc" strokeWidth="2.3" strokeLinecap="round" />
          <polygon points="6.5,17 7,22.5 11.5,19.5" fill="#c084fc" />
        </svg>
      );
    case 'sjf':
      return <LayersIcon size={27} />;
    case 'dynamic-queue':
      return (
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <circle cx="14" cy="7" r="3" fill="#facc15" />
          <circle cx="7" cy="20" r="3" fill="#fbbf24" />
          <circle cx="21" cy="20" r="3" fill="#fbbf24" />
          <path d="M12.5 9.6L8.5 17.4M15.5 9.6L19.5 17.4M10 20h8" stroke="#fde047" strokeWidth="1.9" />
        </svg>
      );
    default:
      return (
        <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
          <path d="M7 24L21 7M23 24L9 7" stroke="#f5d0fe" strokeWidth="2" strokeLinecap="round" />
          <polygon points="10,7 15,9 12,13 7,11" fill="#e879f9" />
          <polygon points="20,7 15,9 18,13 23,11" fill="#ffffff" />
        </svg>
      );
  }
};

function computeLaneSubSegments(
  algo: ArenaAlgorithmResult,
  cursorMs: number,
  isDone: boolean
): SegTone[] {
  const buckets: SegTone[] = new Array<SegTone>(9).fill('empty');
  const totalMs = Math.max(1, algo.medianMs);
  const effectiveCursor = isDone ? totalMs : cursorMs;

  if (algo.replaySegments.length === 0) {
    const filled = Math.min(9, Math.round((effectiveCursor / totalMs) * 9));
    for (let i = 0; i < filled; i++) {
      buckets[i] = ALGO_BASE_TONES[algo.id];
    }
    return buckets;
  }

  const slotMs = totalMs / 9;
  for (let b = 0; b < 9; b++) {
    const startB = b * slotMs;
    const endB = (b + 1) * slotMs;
    if (effectiveCursor < startB) continue;

    const overlapping = algo.replaySegments.filter(
      (s) => s.endMs >= startB && s.startMs <= Math.min(endB, effectiveCursor)
    );
    if (overlapping.length === 0) {
      buckets[b] = ALGO_BASE_TONES[algo.id];
      continue;
    }
    const hasSteal = overlapping.some((s) => s.stolen);
    if (hasSteal) {
      buckets[b] = 'lime';
    } else {
      const sample = overlapping[overlapping.length - 1];
      buckets[b] =
        sample.kind === 'prime' ? 'cyan' : sample.kind === 'matrix' ? 'magenta' : 'violet';
    }
  }
  return buckets;
}

export const ArenaView: React.FC = () => {
  const maxWorkers = useSystemStore((s) => s.maxWorkers);
  const msPerUnit = useSystemStore((s) => s.msPerUnit);
  const arena = useSystemStore((s) => s.arena);
  const setArenaState = useSystemStore((s) => s.setArenaState);
  const setMsPerUnit = useSystemStore((s) => s.setMsPerUnit);

  const [menuOpen, setMenuOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number }>({
    top: 0,
    right: 24,
  });
  const [replayCursorMs, setReplayCursorMs] = useState(0);
  const [replaySpeedFactor, setReplaySpeedFactor] = useState<number | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const runningPromiseRef = useRef<Promise<void> | null>(null);
  const runningRef = useRef(false);
  const replayRafRef = useRef<number | null>(null);
  const raceTokenRef = useRef(0);

  const stopReplayAnimation = useCallback(() => {
    if (replayRafRef.current !== null) {
      cancelAnimationFrame(replayRafRef.current);
      replayRafRef.current = null;
    }
  }, []);

  const cancelActiveRaceAndWait = useCallback(async () => {
    raceTokenRef.current += 1;
    stopReplayAnimation();
    abortRef.current?.abort();
    const pending = runningPromiseRef.current;
    if (pending) {
      try {
        await pending;
      } catch {
        // Expected on abort
      }
    }
    runningRef.current = false;
    setArenaState({
      status: 'idle',
      progressLabel: '',
      algorithms: [],
      winnerId: null,
      totalRaceMs: null,
      speedupVsFcfs: null,
      fromCache: false,
      error: null,
    });
  }, [setArenaState, stopReplayAnimation]);

  const startSynchronizedReplay = useCallback(
    (algorithms: ArenaAlgorithmResult[], token: number) => {
      stopReplayAnimation();
      const slowestMs = Math.max(1, ...algorithms.map((a) => a.medianMs));
      const targetReplayWallMs = Math.max(5000, slowestMs);
      const factor = slowestMs / targetReplayWallMs;
      setReplaySpeedFactor(factor);
      setReplayCursorMs(0);

      const startWall = performance.now();
      const step = (now: number) => {
        if (token !== raceTokenRef.current) return;
        const elapsedWall = now - startWall;
        const progress = Math.min(1, elapsedWall / targetReplayWallMs);
        setReplayCursorMs(progress * slowestMs);
        if (progress < 1) {
          replayRafRef.current = requestAnimationFrame(step);
        } else {
          replayRafRef.current = null;
          setArenaState({ status: 'done' });
        }
      };
      replayRafRef.current = requestAnimationFrame(step);
    },
    [setArenaState, stopReplayAnimation]
  );

  const startRace = useCallback(
    async (presetOverride?: ArenaPreset) => {
      await cancelActiveRaceAndWait();

      const token = ++raceTokenRef.current;
      runningRef.current = true;
      setMenuOpen(false);

      const ac = new AbortController();
      abortRef.current = ac;

      const preset = presetOverride ?? useSystemStore.getState().arena.preset;
      const workerCount = Math.max(
        1,
        Number.isFinite(maxWorkers) && maxWorkers > 0 ? maxWorkers : 4
      );
      const taskCount = 1000;
      const reps = 3;

      const execPromise = (async () => {
        try {
          if (typeof Worker === 'undefined') {
            throw new Error('Web Workers are not supported in this browser.');
          }

          setArenaState({
            status: 'measuring',
            preset,
            progressLabel: 'Calibrating CPU workload...',
            taskCount,
            workersUsed: workerCount,
            algorithms: [],
            winnerId: null,
            checksumsMatch: true,
            totalRaceMs: null,
            speedupVsFcfs: null,
            fromCache: false,
            error: null,
          });

          let unitCosts = useSystemStore.getState().msPerUnit;
          if (!unitCosts) {
            unitCosts = await calibrateUnitCosts(ac.signal);
            if (ac.signal.aborted || token !== raceTokenRef.current) return;
            setMsPerUnit(unitCosts);
          }

          const workload = generateWorkload({
            count: taskCount,
            type: PRESET_TO_WORKLOAD[preset],
            seed: PRESET_SEEDS[preset],
            msPerUnit: unitCosts,
            targetSingleThreadMs: Math.min(4800, 1200 + workerCount * 200),
          });

          setArenaState({
            skewCv: workload.skewCv,
            heaviestTaskPct: workload.heaviestTaskPct,
            progressLabel: 'Warming up Web Worker pool...',
          });

          await runScheduled({
            tasks: workload.tasks.slice(0, Math.min(120, workload.tasks.length)),
            workerCount,
            scheduler: 'dynamic-queue',
            signal: ac.signal,
            snapshotIntervalMs: 250,
          });
          if (ac.signal.aborted || token !== raceTokenRef.current) return;

          const resultsByAlgo = new Map<SchedulerId, RunResult[]>();
          for (const s of SCHEDULERS) {
            resultsByAlgo.set(s.id, []);
          }

          const raceWallStart = performance.now();
          let lastLabelUpdate = 0;

          for (let rep = 0; rep < reps; rep++) {
            for (let offset = 0; offset < SCHEDULERS.length; offset++) {
              if (ac.signal.aborted || token !== raceTokenRef.current) return;
              const sched = SCHEDULERS[(offset + rep) % SCHEDULERS.length];
              const now = performance.now();
              if (now - lastLabelUpdate >= 220 || offset === 0) {
                lastLabelUpdate = now;
                setArenaState({
                  progressLabel: `Measuring ${sched.name} ${offset + 1}/${SCHEDULERS.length}, rep ${rep + 1}/${reps}`,
                });
              }

              const runRes = await runScheduled({
                tasks: workload.tasks,
                workerCount,
                scheduler: sched.id,
                signal: ac.signal,
                snapshotIntervalMs: 250,
              });
              if (ac.signal.aborted || token !== raceTokenRef.current) return;
              resultsByAlgo.get(sched.id)?.push(runRes);
            }
          }

          const totalRaceMs = performance.now() - raceWallStart;

          const algoResults: ArenaAlgorithmResult[] = SCHEDULERS.map((sched) => {
            const runs = resultsByAlgo.get(sched.id) ?? [];
            const times = runs.map((r) => r.makespanMs);
            const { median, iqr } = computeMedianAndIqr(times);

            let closest = runs[0];
            let minDiff = Math.abs((closest?.makespanMs ?? median) - median);
            for (const r of runs) {
              const diff = Math.abs(r.makespanMs - median);
              if (diff < minDiff) {
                minDiff = diff;
                closest = r;
              }
            }

            const busy =
              closest?.perWorkerBusyMs ?? new Array<number>(workerCount).fill(0);
            const imbalanceRatio = computeImbalanceRatio(busy);
            const stealCount = closest?.stealCount ?? 0;

            return {
              id: sched.id,
              name: sched.name,
              subtitle: sched.subtitle,
              medianMs: median,
              iqrMs: iqr,
              imbalanceRatio,
              stealCount,
              checksum: closest?.checksum ?? 0,
              perWorkerBusyMs: busy,
              replaySegments: closest?.segments ?? [],
            };
          });

          const sortedBySpeed = [...algoResults].sort((a, b) => a.medianMs - b.medianMs);
          const winner = sortedBySpeed[0];
          const fcfsResult = algoResults.find((a) => a.id === 'fcfs');
          const speedupVsFcfs =
            fcfsResult && winner && winner.medianMs > 0
              ? fcfsResult.medianMs / winner.medianMs
              : 1;

          const refChecksum = algoResults[0]?.checksum ?? 0;
          const checksumsMatch = algoResults.every((a) => a.checksum === refChecksum);
          const finishedAt = Date.now();

          console.table(
            algoResults.map((a) => ({
              preset: PRESET_LABELS[preset],
              algorithm: a.name,
              'median ms': Number(a.medianMs.toFixed(1)),
              imbalance: Number(a.imbalanceRatio.toFixed(2)),
              steals: a.stealCount,
            }))
          );

          const cacheEntry: ArenaPresetCacheEntry = {
            preset,
            taskCount: workload.tasks.length,
            workersUsed: workerCount,
            algorithms: algoResults,
            winnerId: winner?.id ?? null,
            checksumsMatch,
            totalRaceMs,
            speedupVsFcfs,
            skewCv: workload.skewCv,
            heaviestTaskPct: workload.heaviestTaskPct,
            ts: finishedAt,
          };

          const prevCache = useSystemStore.getState().arena.cache ?? {};
          setArenaState({
            status: 'replaying',
            preset,
            progressLabel: 'Synchronized timeline replay...',
            taskCount: workload.tasks.length,
            workersUsed: workerCount,
            algorithms: algoResults,
            winnerId: winner?.id ?? null,
            checksumsMatch,
            totalRaceMs,
            speedupVsFcfs,
            skewCv: workload.skewCv,
            heaviestTaskPct: workload.heaviestTaskPct,
            fromCache: false,
            cache: { ...prevCache, [preset]: cacheEntry },
            ts: finishedAt,
            error: null,
          });

          startSynchronizedReplay(algoResults, token);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (ac.signal.aborted || token !== raceTokenRef.current) return;
          const msg = err instanceof Error ? err.message : 'Arena race failed.';
          setArenaState({
            status: 'idle',
            progressLabel: '',
            error: msg,
          });
        } finally {
          if (token === raceTokenRef.current) {
            runningRef.current = false;
            runningPromiseRef.current = null;
            if (ac.signal.aborted && useSystemStore.getState().arena.status === 'measuring') {
              setArenaState({ status: 'idle', progressLabel: '' });
            }
          }
        }
      })();

      runningPromiseRef.current = execPromise;
      await execPromise;
    },
    [
      cancelActiveRaceAndWait,
      maxWorkers,
      setArenaState,
      setMsPerUnit,
      startSynchronizedReplay,
    ]
  );

  const handleSelectPreset = useCallback(
    async (mode: ArenaPreset) => {
      setMenuOpen(false);
      const current = useSystemStore.getState().arena;
      if (
        mode === current.preset &&
        (current.status === 'done' ||
          current.status === 'measuring' ||
          current.status === 'replaying')
      ) {
        return;
      }

      await cancelActiveRaceAndWait();
      setArenaState({
        preset: mode,
        error: null,
      });

      const cached = useSystemStore.getState().arena.cache?.[mode];
      if (cached) {
        setReplaySpeedFactor(null);
        setArenaState({
          status: 'done',
          preset: mode,
          progressLabel: '',
          taskCount: cached.taskCount,
          workersUsed: cached.workersUsed,
          algorithms: cached.algorithms,
          winnerId: cached.winnerId,
          checksumsMatch: cached.checksumsMatch,
          totalRaceMs: cached.totalRaceMs,
          speedupVsFcfs: cached.speedupVsFcfs,
          skewCv: cached.skewCv,
          heaviestTaskPct: cached.heaviestTaskPct,
          fromCache: true,
          ts: cached.ts,
          error: null,
        });
        return;
      }

      void startRace(mode);
    },
    [cancelActiveRaceAndWait, setArenaState, startRace]
  );

  const updateMenuPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setMenuPosition({
      top: rect.bottom + 8,
      right: Math.max(12, window.innerWidth - rect.right),
    });
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    updateMenuPosition();
    setHighlightedIdx(Math.max(0, PRESET_KEYS.indexOf(arena.preset)));
    const focusTimer = window.requestAnimationFrame(() => {
      menuRef.current?.focus();
    });

    const handleOutsideClick = (evt: MouseEvent) => {
      const target = evt.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };

    const handleGlobalKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        evt.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportChange = () => updateMenuPosition();

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleGlobalKey);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleGlobalKey);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [arena.preset, menuOpen, updateMenuPosition]);

  useEffect(() => {
    const handleVisibility = () => {
      const st = useSystemStore.getState().arena.status;
      if (
        document.visibilityState === 'hidden' &&
        (runningRef.current || st === 'measuring' || st === 'replaying')
      ) {
        raceTokenRef.current += 1;
        abortRef.current?.abort();
        runningRef.current = false;
        stopReplayAnimation();
        setArenaState({
          status: 'idle',
          progressLabel: 'Cancelled when tab hidden — click Start Race to run again',
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let autoTimer: number | undefined;
    const initState = useSystemStore.getState().arena;
    if (initState.status === 'idle' && !initState.progressLabel && !initState.error) {
      autoTimer = window.setTimeout(() => {
        void startRace();
      }, 30);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (autoTimer !== undefined) window.clearTimeout(autoTimer);
      raceTokenRef.current += 1;
      abortRef.current?.abort();
      runningRef.current = false;
      stopReplayAnimation();
      const curStatus = useSystemStore.getState().arena.status;
      if (curStatus === 'measuring' || curStatus === 'replaying') {
        setArenaState({ status: 'idle', progressLabel: '' });
      }
    };
  }, [setArenaState, startRace, stopReplayAnimation]);

  const liveWorkloadStats = useMemo(() => {
    if (arena.skewCv !== null && arena.heaviestTaskPct !== null) {
      return {
        skewCv: arena.skewCv,
        heaviestTaskPct: arena.heaviestTaskPct,
      };
    }
    const preview = generateWorkload({
      count: 1000,
      type: PRESET_TO_WORKLOAD[arena.preset],
      seed: PRESET_SEEDS[arena.preset],
      msPerUnit: msPerUnit ?? undefined,
      targetSingleThreadMs: Math.min(4800, 1200 + maxWorkers * 200),
    });
    return {
      skewCv: preview.skewCv,
      heaviestTaskPct: preview.heaviestTaskPct,
    };
  }, [arena.heaviestTaskPct, arena.preset, arena.skewCv, maxWorkers, msPerUnit]);

  const ranked = [...arena.algorithms].sort((a, b) => a.medianMs - b.medianMs);
  const fastest = ranked[0] ?? null;

  const isMeasuring = arena.status === 'measuring';
  const isReplaying = arena.status === 'replaying';
  const isDone = arena.status === 'done';

  const displayRows: ArenaAlgorithmResult[] =
    arena.algorithms.length > 0
      ? arena.algorithms
      : SCHEDULERS.map((s) => ({
          id: s.id,
          name: s.name,
          subtitle: s.subtitle,
          medianMs: 0,
          iqrMs: 0,
          imbalanceRatio: 1,
          stealCount: 0,
          checksum: 0,
          perWorkerBusyMs: [],
          replaySegments: [],
        }));

  const maxMedianMs = Math.max(1, ...displayRows.map((a) => a.medianMs));

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isMeasuring) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!menuOpen) {
        setMenuOpen(true);
      } else {
        setHighlightedIdx((idx) =>
          e.key === 'ArrowDown'
            ? (idx + 1) % PRESET_KEYS.length
            : (idx - 1 + PRESET_KEYS.length) % PRESET_KEYS.length
        );
      }
    } else if (e.key === 'Escape' && menuOpen) {
      e.preventDefault();
      setMenuOpen(false);
    } else if ((e.key === 'Enter' || e.key === ' ') && menuOpen) {
      e.preventDefault();
      void handleSelectPreset(PRESET_KEYS[highlightedIdx]);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((idx) => (idx + 1) % PRESET_KEYS.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((idx) => (idx - 1 + PRESET_KEYS.length) % PRESET_KEYS.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void handleSelectPreset(PRESET_KEYS[highlightedIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <section className="arena-screen" aria-label="Algorithm Arena">
      {/* Arena Header Row */}
      <div className="arena-header">
        <div className="arena-title-block">
          <span className="arena-brand-chip">
            <CpuBrandIcon size={40} />
          </span>
          <div>
            <h1 className="arena-title">
              Algorithm <span className="arena-title-accent">Arena</span>
            </h1>
            <div className="arena-subtitle-row">
              <span>Race for the Best Scheduling Strategy</span>
              <span className="arena-subtitle-line" aria-hidden="true" />
              <span className="arena-subtitle-diamond" aria-hidden="true" />
              <span className="arena-skew-chip">
                Skew: <strong>{liveWorkloadStats.skewCv.toFixed(2)}</strong> &bull; Heaviest task:{' '}
                <strong>{liveWorkloadStats.heaviestTaskPct.toFixed(1)}%</strong> of total work
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls: Verification + Cached/Replay tags + Start Race + Workload Dropdown */}
        <div className="arena-header-actions">
          {arena.algorithms.length > 0 && (isDone || isReplaying) && (
            <span
              className={`arena-verify-pill ${
                arena.checksumsMatch ? 'is-verified' : 'is-mismatch'
              }`}
              title={`Checksum: 0x${(arena.algorithms[0]?.checksum ?? 0).toString(16)}`}
            >
              {arena.checksumsMatch ? '\u2713 Results verified identical' : '\u26A0 Checksum mismatch'}
            </span>
          )}

          {isDone && arena.fromCache && (
            <span className="arena-cached-pill" title="Instant session result — click Start Race to re-measure">
              cached
            </span>
          )}

          {replaySpeedFactor !== null && (isReplaying || isDone) && !arena.fromCache && (
            <span className="arena-replay-tag">replay &times;{replaySpeedFactor.toFixed(2)}</span>
          )}

          <button
            type="button"
            disabled={isMeasuring}
            className="arena-start-btn neon-flow-box flow-cyan"
            onClick={() => void startRace(arena.preset)}
          >
            <span>&#9654;</span>
            <span>{isMeasuring ? 'Measuring...' : 'Start Race'}</span>
          </button>

          <div className="arena-workload-wrap">
            <button
              ref={triggerRef}
              type="button"
              disabled={isMeasuring}
              title={isMeasuring ? 'Race in progress' : 'Choose workload distribution preset'}
              className="arena-workload-btn neon-flow-box flow-magenta"
              onClick={() => {
                if (!isMeasuring) setMenuOpen((prev) => !prev);
              }}
              onKeyDown={handleTriggerKeyDown}
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
            >
              <ScaleIcon size={20} />
              <span>{PRESET_LABELS[arena.preset]}</span>
              <span className="arena-caret" aria-hidden="true">&#9662;</span>
            </button>
          </div>
        </div>
      </div>

      {/* Portaled Dropdown Menu rendered on document.body with high z-index and opaque glass backdrop */}
      {menuOpen &&
        createPortal(
          <div
            ref={menuRef}
            className="arena-workload-menu arena-workload-menu--portal"
            role="listbox"
            tabIndex={-1}
            aria-label="Workload Preset"
            aria-activedescendant={`arena-preset-opt-${PRESET_KEYS[highlightedIdx]}`}
            onKeyDown={handleMenuKeyDown}
            style={{
              position: 'fixed',
              top: `${menuPosition.top}px`,
              right: `${menuPosition.right}px`,
              zIndex: 9999,
            }}
          >
            {PRESET_KEYS.map((mode, idx) => {
              const isSelected = arena.preset === mode;
              const isHighlighted = highlightedIdx === idx;
              return (
                <button
                  key={mode}
                  id={`arena-preset-opt-${mode}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`arena-workload-opt ${isSelected ? 'is-active' : ''} ${
                    isHighlighted ? 'is-highlighted' : ''
                  }`}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onClick={() => void handleSelectPreset(mode)}
                >
                  <span className="arena-opt-label">{PRESET_LABELS[mode]}</span>
                  {isSelected && (
                    <span className="arena-opt-check" aria-hidden="true">
                      &#10003;
                    </span>
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}

      {(isMeasuring || (arena.status === 'idle' && (arena.progressLabel || arena.error))) && (
        <div className={`arena-status-banner ${arena.error ? 'is-error' : ''}`}>
          {arena.error
            ? arena.error
            : arena.progressLabel || 'Preparing Arena measurement...'}
        </div>
      )}

      {/* Main 2-Column Arena Stage */}
      <div className="arena-main-grid">
        {/* Left: 5 Race Lanes */}
        <div className="arena-lanes-col">
          {displayRows.map((racer) => {
            const isWinner = isDone && arena.winnerId === racer.id;
            const visualTone = isWinner ? 'winner' : ALGO_BASE_TONES[racer.id];
            const flowTone = isWinner ? 'amber' : ALGO_BASE_TONES[racer.id];

            let pct = 0;
            if (isReplaying && racer.medianMs > 0) {
              pct = Math.min(100, Math.round((replayCursorMs / racer.medianMs) * 100));
            } else if (isDone && fastest && racer.medianMs > 0) {
              pct = Math.min(
                100,
                Math.max(12, Math.round((fastest.medianMs / racer.medianMs) * 100))
              );
            } else if (arena.algorithms.length > 0 && racer.medianMs > 0) {
              pct = Math.min(100, Math.round((racer.medianMs / maxMedianMs) * 100));
            }

            const segments =
              arena.algorithms.length > 0
                ? computeLaneSubSegments(racer, replayCursorMs, isDone)
                : new Array<SegTone>(9).fill('empty');

            return (
              <div
                key={racer.id}
                className={`arena-lane-card neon-flow-box flow-${flowTone} arena-lane-card--${visualTone}`}
              >
                <div className="arena-lane-identity">
                  <span className={`arena-lane-icon arena-lane-icon--${visualTone}`}>
                    <RacerIcon id={racer.id} />
                  </span>
                  <div className="arena-lane-copy">
                    <strong className="arena-lane-name">{racer.name}</strong>
                    <span className="arena-lane-sub">{racer.subtitle}</span>
                  </div>
                </div>

                <div className="arena-lane-bars">
                  <div className="arena-progress-row">
                    <div className="arena-progress-track">
                      <div
                        className={`arena-progress-fill arena-progress-fill--${visualTone}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="arena-pct-label">{pct}%</span>
                  </div>

                  <div className="arena-segments-track" aria-hidden="true">
                    {segments.map((seg, idx) => (
                      <span
                        key={idx}
                        className={`arena-seg-block arena-seg-block--${seg}`}
                      />
                    ))}
                  </div>
                </div>

                {isWinner && (
                  <div className="arena-winner-badge" aria-label="Winner">
                    <svg width="34" height="24" viewBox="0 0 36 24" fill="none" aria-hidden="true">
                      <path
                        d="M4 20L2 7l8.5 6L18 3l7.5 10L34 7l-2 13H4z"
                        fill="#facc15"
                        stroke="#fef08a"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>Winner</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right: Ranking & Fastest Algorithm */}
        <aside className="arena-side-col">
          <div className="neon-border-card flow-violet arena-ranking-card">
            <div className="arena-side-header">
              <span className="arena-trophy-icon" aria-hidden="true">&#127942;</span>
              <h2>Ranking</h2>
            </div>

            {ranked.length === 0 ? (
              <div className="arena-empty-rank">
                {isMeasuring
                  ? arena.progressLabel || 'Measuring real algorithms...'
                  : 'No race yet \u2014 press Start Race'}
              </div>
            ) : (
              <ol className="arena-ranking-list">
                {ranked.map((item, idx) => {
                  const rank = idx + 1;
                  return (
                    <li
                      key={item.id}
                      className={`arena-rank-row ${rank === 1 ? 'is-first' : ''}`}
                      title={`Median: ${item.medianMs.toFixed(1)} ms · IQR: ±${item.iqrMs.toFixed(1)} ms`}
                    >
                      <span className={`rank-badge rank-badge--${rank <= 3 ? rank : 'other'}`}>
                        {rank}
                      </span>
                      <span className="rank-name">{item.name}</span>
                      <strong className="rank-time">{Math.round(item.medianMs)} ms</strong>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <div className="neon-border-card flow-cyan arena-fastest-card">
            <div className="arena-fastest-header">
              <span className="arena-flag-icon" aria-hidden="true">&#9873;</span>
              <span>Fastest Algorithm</span>
            </div>
            <div className="arena-fastest-name">
              {fastest ? fastest.name : isMeasuring ? 'Measuring...' : '--'}
            </div>
            <div className="arena-fastest-time">
              {fastest ? (
                <>
                  Median Time: <strong>{Math.round(fastest.medianMs)} ms</strong>
                  {fastest.iqrMs > 0 ? ` (\u00B1${Math.round(fastest.iqrMs)} IQR)` : ''}
                </>
              ) : (
                'Waiting for race completion'
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Summary Bar */}
      <div className="arena-bottom-bar neon-flow-box flow-cyan">
        <div className="arena-bottom-metric">
          <RocketIcon size={28} />
          <div>
            <span>Total Time</span>
            <strong>
              {arena.totalRaceMs !== null ? `${(arena.totalRaceMs / 1000).toFixed(2)} s` : '--'}
            </strong>
          </div>
        </div>

        <span className="arena-bottom-sep" aria-hidden="true" />

        <div className="arena-bottom-metric">
          <NavResultsIcon size={24} className="arena-bottom-cyan" />
          <div>
            <span>Total Tasks</span>
            <strong>{arena.taskCount}</strong>
          </div>
        </div>

        <span className="arena-bottom-sep" aria-hidden="true" />

        <div className="arena-bottom-metric">
          <BoltIcon size={26} />
          <div>
            <span>Speedup vs FCFS</span>
            <strong>
              {arena.speedupVsFcfs !== null ? `${arena.speedupVsFcfs.toFixed(2)}x` : '--'}
            </strong>
          </div>
        </div>
      </div>
    </section>
  );
};

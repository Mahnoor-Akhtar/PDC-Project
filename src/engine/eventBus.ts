/**
 * Lightweight typed event bus so ArchitectureView can light up in real time
 * whenever Problem, Simulator, Arena, or Benchmark dispatches or completes work.
 */

import type { ExecutionSegment, InternalStrategyId } from './types';

export type EngineEvent =
  | { type: 'runStart'; strategyId: InternalStrategyId; workers: number; taskCount: number }
  | { type: 'dispatch'; workerId: number; taskId: number; units: number; stolen: boolean }
  | { type: 'result'; workerId: number; segment: ExecutionSegment }
  | { type: 'steal'; thiefWorkerId: number; victimWorkerId: number; taskId: number }
  | { type: 'runEnd'; strategyId: InternalStrategyId; makespanMs: number };

type Listener = (event: EngineEvent) => void;

const listeners = new Set<Listener>();

export function emitEngineEvent(event: EngineEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Never let a UI subscriber break engine execution
    }
  }
}

export function subscribeEngineEvents(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

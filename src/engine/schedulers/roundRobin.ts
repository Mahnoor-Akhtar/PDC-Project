import type { Task, WorkItem, WorkerItemResult } from '../types';
import type { SchedulerInstance } from './types';

/** Quantum = 25% of average task units (clamped to >= 1 unit). */
export const RR_QUANTUM_FRACTION = 0.25;

interface RrEntry {
  task: Task;
  nextUnit: number;
  sliceIndex: number;
}

/**
 * Round Robin (Time Slicing):
 * Uses a fixed unit quantum (~25% of average task duration). A worker runs at most
 * one quantum at a time; unfinished tasks are re-queued to the tail on completion.
 * Context-switch cost (extra worker messages) is real and measured.
 */
export function createRoundRobinScheduler(): SchedulerInstance {
  let readyQueue: RrEntry[] = [];
  let quantumUnits = 2;
  const taskMap = new Map<number, Task>();
  const sliceMap = new Map<number, number>();

  return {
    id: 'round-robin',
    name: 'Round Robin',
    description: 'Time-sliced cyclic dispatch rotating fairly across active workers.',
    init(tasks) {
      taskMap.clear();
      sliceMap.clear();
      const ordered = [...tasks].sort((a, b) => a.arrivalIndex - b.arrivalIndex);
      const totalUnits = ordered.reduce((acc, t) => acc + t.units, 0);
      const avgUnits = ordered.length > 0 ? totalUnits / ordered.length : 4;
      quantumUnits = Math.max(1, Math.round(avgUnits * RR_QUANTUM_FRACTION));

      readyQueue = ordered.map((task) => {
        taskMap.set(task.id, task);
        sliceMap.set(task.id, 0);
        return { task, nextUnit: 0, sliceIndex: 0 };
      });
    },
    next() {
      if (readyQueue.length === 0) return null;
      const entry = readyQueue.shift()!;
      const toUnit = Math.min(entry.task.units, entry.nextUnit + quantumUnits);
      const item: WorkItem = {
        taskId: entry.task.id,
        kind: entry.task.kind,
        fromUnit: entry.nextUnit,
        toUnit,
        seed: entry.task.seed,
        sliceIndex: entry.sliceIndex,
        stolen: false,
      };
      return [item];
    },
    onComplete(_workerId, results: WorkerItemResult[]) {
      for (const res of results) {
        const task = taskMap.get(res.taskId);
        if (!task) continue;
        if (res.toUnit < task.units) {
          const nextSlice = (sliceMap.get(task.id) ?? 0) + 1;
          sliceMap.set(task.id, nextSlice);
          readyQueue.push({
            task,
            nextUnit: res.toUnit,
            sliceIndex: nextSlice,
          });
        }
      }
    },
    stats() {
      return { stealCount: 0, stolenTaskCount: 0, lastSteal: null };
    },
  };
}

import type { Task, WorkItem } from '../types';
import type { SchedulerInstance, SchedulerStats } from './types';

interface DequeEntry {
  task: Task;
  stolen: boolean;
}

/**
 * Work Stealing:
 * Tasks are initially distributed round-robin across per-worker deques.
 * Each worker pops from the head of its own deque; when empty, it steals half
 * (at least 1) from the tail of the victim deque with the most remaining units.
 *
 * Viva Note: Stealing is coordinated by the main-thread scheduler because browser
 * Web Workers cannot share memory deques without SharedArrayBuffer + COOP/COEP headers.
 */
export function createWorkStealingScheduler(): SchedulerInstance {
  let deques: DequeEntry[][] = [];
  let stealCount = 0;
  let stolenTaskCount = 0;
  let lastSteal: SchedulerStats['lastSteal'] = null;

  const remainingUnitsOf = (deque: DequeEntry[]): number => {
    let sum = 0;
    for (const item of deque) sum += item.task.units;
    return sum;
  };

  return {
    id: 'work-stealing',
    name: 'Work Stealing',
    description: 'Per-worker deques where idle workers steal half from the busiest victim.',
    init(tasks, workerCount) {
      const count = Math.max(1, workerCount);
      deques = Array.from({ length: count }, () => []);
      stealCount = 0;
      stolenTaskCount = 0;
      lastSteal = null;

      const ordered = [...tasks].sort((a, b) => a.arrivalIndex - b.arrivalIndex);
      ordered.forEach((task, idx) => {
        deques[idx % count].push({ task, stolen: false });
      });
    },
    next(workerId) {
      lastSteal = null;
      const own = deques[workerId];
      if (!own) return null;

      if (own.length > 0) {
        const entry = own.shift()!;
        const item: WorkItem = {
          taskId: entry.task.id,
          kind: entry.task.kind,
          fromUnit: 0,
          toUnit: entry.task.units,
          seed: entry.task.seed,
          sliceIndex: 0,
          stolen: entry.stolen,
        };
        return [item];
      }

      // Find victim with the most remaining estimated units
      let victimId = -1;
      let maxUnits = 0;
      for (let w = 0; w < deques.length; w++) {
        if (w === workerId || deques[w].length === 0) continue;
        const u = remainingUnitsOf(deques[w]);
        if (u > maxUnits) {
          maxUnits = u;
          victimId = w;
        }
      }

      if (victimId === -1) return null;

      const victimDeque = deques[victimId];
      const stealAmount = Math.max(1, Math.floor(victimDeque.length / 2));
      const stolenEntries: DequeEntry[] = [];
      for (let i = 0; i < stealAmount && victimDeque.length > 0; i++) {
        const tail = victimDeque.pop()!;
        stolenEntries.push({ task: tail.task, stolen: true });
      }

      if (stolenEntries.length === 0) return null;

      stealCount++;
      stolenTaskCount += stolenEntries.length;

      // Pop one to run immediately and keep the rest in own deque
      const first = stolenEntries.shift()!;
      for (const rest of stolenEntries) {
        own.push(rest);
      }

      lastSteal = {
        thiefWorkerId: workerId,
        victimWorkerId: victimId,
        taskId: first.task.id,
      };

      const item: WorkItem = {
        taskId: first.task.id,
        kind: first.task.kind,
        fromUnit: 0,
        toUnit: first.task.units,
        seed: first.task.seed,
        sliceIndex: 0,
        stolen: true,
      };
      return [item];
    },
    onComplete() {
      // Handled at dispatch
    },
    stats() {
      return { stealCount, stolenTaskCount, lastSteal };
    },
  };
}

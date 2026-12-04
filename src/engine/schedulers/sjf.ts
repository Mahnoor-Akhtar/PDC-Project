import type { Task } from '../types';
import type { SchedulerInstance } from './types';

/**
 * SJF (Shortest Job First):
 * Global queue sorted by task units ascending (shortest first), non-preemptive.
 * Note: assumes task length (units) is known in advance before dispatch.
 */
export function createSjfScheduler(): SchedulerInstance {
  let queue: Task[] = [];
  let cursor = 0;

  return {
    id: 'sjf',
    name: 'SJF',
    description: 'Shortest Job First — prioritizes smaller tasks to lower wait time.',
    init(tasks) {
      queue = [...tasks].sort(
        (a, b) => a.units - b.units || a.arrivalIndex - b.arrivalIndex
      );
      cursor = 0;
    },
    next() {
      if (cursor >= queue.length) return null;
      const task = queue[cursor++];
      return [
        {
          taskId: task.id,
          kind: task.kind,
          fromUnit: 0,
          toUnit: task.units,
          seed: task.seed,
          sliceIndex: 0,
          stolen: false,
        },
      ];
    },
    onComplete() {
      // Non-preemptive
    },
    stats() {
      return { stealCount: 0, stolenTaskCount: 0, lastSteal: null };
    },
  };
}

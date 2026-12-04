import type { Task, WorkItem } from '../types';
import type { SchedulerInstance } from './types';

/**
 * Internal-only strategy for ProblemView ("Before" panel) — hidden from the 5-algorithm registry.
 * Sorts tasks heaviest-first and statically assigns the heavy contiguous block to Worker 0
 * with zero rebalancing so Worker 0 becomes overloaded while Workers 1..N finish early and sit idle.
 */
export function createStaticSkewedScheduler(): SchedulerInstance {
  let buckets: Task[][] = [];

  return {
    id: 'static-skewed',
    name: 'Static Skewed',
    description: 'Static contiguous assignment without rebalancing (Before demo).',
    init(tasks, workerCount) {
      const count = Math.max(1, workerCount);
      buckets = Array.from({ length: count }, () => []);

      if (count === 1) {
        buckets[0] = [...tasks];
        return;
      }

      // Sort heaviest tasks first and give the heavy front portion (~75% of tasks/heaviest items) to Worker 0
      const sorted = [...tasks].sort((a, b) => b.units - a.units);
      const heavyCount = Math.max(1, Math.ceil(sorted.length * 0.72));
      buckets[0] = sorted.slice(0, heavyCount);

      const remaining = sorted.slice(heavyCount);
      remaining.forEach((task, idx) => {
        const target = 1 + (idx % (count - 1));
        buckets[target].push(task);
      });
    },
    next(workerId) {
      const bucket = buckets[workerId];
      if (!bucket || bucket.length === 0) return null;
      const task = bucket.shift()!;
      const item: WorkItem = {
        taskId: task.id,
        kind: task.kind,
        fromUnit: 0,
        toUnit: task.units,
        seed: task.seed,
        sliceIndex: 0,
        stolen: false,
      };
      return [item];
    },
    onComplete() {
      // Static non-rebalancing
    },
    stats() {
      return { stealCount: 0, stolenTaskCount: 0, lastSteal: null };
    },
  };
}

import type { Task, WorkItem } from '../types';
import type { SchedulerInstance } from './types';

/**
 * Dynamic Queue (Guided Self-Scheduling):
 * An idle worker pulls a chunk of max(1, ceil(remaining / (2 * workers))) tasks
 * in arrival order and executes them back-to-back in a single worker message.
 */
export function createDynamicQueueScheduler(): SchedulerInstance {
  let queue: Task[] = [];
  let cursor = 0;
  let workers = 1;

  return {
    id: 'dynamic-queue',
    name: 'Dynamic Work Queue',
    description: 'Guided adaptive queue dispatching chunks of max(1, ceil(rem / 2N)) tasks.',
    init(tasks, workerCount) {
      queue = [...tasks].sort((a, b) => a.arrivalIndex - b.arrivalIndex);
      cursor = 0;
      workers = Math.max(1, workerCount);
    },
    next() {
      const remaining = queue.length - cursor;
      if (remaining <= 0) return null;

      const chunkSize = Math.max(1, Math.ceil(remaining / (2 * workers)));
      const batch: WorkItem[] = [];
      for (let i = 0; i < chunkSize && cursor < queue.length; i++) {
        const task = queue[cursor++];
        batch.push({
          taskId: task.id,
          kind: task.kind,
          fromUnit: 0,
          toUnit: task.units,
          seed: task.seed,
          sliceIndex: 0,
          stolen: false,
        });
      }
      return batch;
    },
    onComplete() {
      // Tasks run to completion in batch
    },
    stats() {
      return { stealCount: 0, stolenTaskCount: 0, lastSteal: null };
    },
  };
}

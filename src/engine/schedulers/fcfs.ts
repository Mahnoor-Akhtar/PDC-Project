import type { Task, WorkItem } from '../types';
import type { SchedulerInstance } from './types';

/**
 * FCFS (First Come First Serve):
 * One global FIFO queue in exact arrival order. Any idle worker pops the head task
 * and runs it non-preemptively to completion.
 */
export function createFcfsScheduler(): SchedulerInstance {
  let queue: Task[] = [];
  let cursor = 0;

  return {
    id: 'fcfs',
    name: 'FCFS',
    description: 'First Come First Serve — executes tasks in exact arrival order.',
    init(tasks) {
      queue = [...tasks].sort((a, b) => a.arrivalIndex - b.arrivalIndex);
      cursor = 0;
    },
    next() {
      if (cursor >= queue.length) return null;
      const task = queue[cursor++];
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
      // Non-preemptive: no requeue needed
    },
    stats() {
      return { stealCount: 0, stolenTaskCount: 0, lastSteal: null };
    },
  };
}

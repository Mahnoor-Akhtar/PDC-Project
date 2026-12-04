import type { InternalStrategyId, Task, WorkItem, WorkerItemResult } from '../types';

export interface SchedulerStats {
  stealCount: number;
  stolenTaskCount: number;
  lastSteal: { thiefWorkerId: number; victimWorkerId: number; taskId: number } | null;
}

export interface SchedulerInstance {
  id: InternalStrategyId;
  name: string;
  description: string;
  init: (tasks: Task[], workerCount: number) => void;
  next: (workerId: number) => WorkItem[] | null;
  onComplete: (workerId: number, results: WorkerItemResult[]) => void;
  stats: () => SchedulerStats;
}

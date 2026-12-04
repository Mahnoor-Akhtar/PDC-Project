import type { InternalStrategyId, SchedulerId } from '../types';
import { createDynamicQueueScheduler } from './dynamicQueue';
import { createFcfsScheduler } from './fcfs';
import { createRoundRobinScheduler } from './roundRobin';
import { createSjfScheduler } from './sjf';
import { createStaticSkewedScheduler } from './staticSkewed';
import type { SchedulerInstance } from './types';
import { createWorkStealingScheduler } from './workStealing';

export type { SchedulerInstance, SchedulerStats } from './types';

export interface SchedulerMetadata {
  id: SchedulerId;
  name: string;
  subtitle: string;
  description: string;
}

/**
 * Central 5-algorithm registry used by Home, Simulator dropdown, Arena, and Results.
 * Internal strategies like 'static-skewed' are kept hidden from this public list.
 */
export const SCHEDULERS: SchedulerMetadata[] = [
  {
    id: 'fcfs',
    name: 'FCFS',
    subtitle: 'First Come First Serve',
    description: 'First Come First Serve — executes tasks in exact arrival order.',
  },
  {
    id: 'round-robin',
    name: 'Round Robin',
    subtitle: 'Time Slicing',
    description: 'Time-sliced cyclic dispatch rotating fairly across active workers.',
  },
  {
    id: 'sjf',
    name: 'SJF',
    subtitle: 'Shortest Job First',
    description: 'Shortest Job First — prioritizes smaller tasks to lower wait time.',
  },
  {
    id: 'dynamic-queue',
    name: 'Dynamic Queue',
    subtitle: 'Adaptive Queue',
    description: 'Guided adaptive queue assigning chunks to balance load with low overhead.',
  },
  {
    id: 'work-stealing',
    name: 'Work Stealing',
    subtitle: 'Steal Tasks Dynamically',
    description: 'Idle workers pull pending tasks from overloaded worker deques dynamically.',
  },
];

export const ALGORITHM_COUNT = SCHEDULERS.length;

export function createScheduler(id: InternalStrategyId): SchedulerInstance {
  switch (id) {
    case 'fcfs':
      return createFcfsScheduler();
    case 'round-robin':
      return createRoundRobinScheduler();
    case 'sjf':
      return createSjfScheduler();
    case 'dynamic-queue':
      return createDynamicQueueScheduler();
    case 'work-stealing':
      return createWorkStealingScheduler();
    case 'static-skewed':
      return createStaticSkewedScheduler();
    case 'sequential':
    default:
      return createFcfsScheduler();
  }
}

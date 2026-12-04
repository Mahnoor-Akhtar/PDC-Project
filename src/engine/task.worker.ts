/**
 * Real CPU-bound divisible task worker.
 * Executes deterministic units of 'prime', 'matrix', or 'sort' work,
 * folds outputs into an integer checksum (prevents dead-code elimination + verifies correctness),
 * and posts back absolute timestamps using performance.timeOrigin + performance.now().
 */

import type {
  TaskKind,
  WorkerItemResult,
  WorkerRequest,
  WorkerResponse,
} from './types';

function seededNext(state: number): number {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if ((n & 1) === 0) return false;
  const limit = Math.sqrt(n);
  for (let d = 3; d <= limit; d += 2) {
    if (n % d === 0) return false;
  }
  return true;
}

/**
 * Executes 1 unit of 'prime' work: counts primes in a fixed 420-integer window
 * derived deterministically from (seed, unitIndex).
 */
function runPrimeUnit(seed: number, unitIndex: number): number {
  const base = 10_000 + ((seed + unitIndex * 37) % 12_000);
  let count = 0;
  let acc = 0;
  for (let n = base; n < base + 420; n++) {
    if (isPrime(n)) {
      count++;
      acc = (acc + n) | 0;
    }
  }
  return (acc ^ (count * 31)) | 0;
}

/**
 * Executes 1 unit of 'matrix' work: multiplies two deterministic 10x10 float blocks.
 */
function runMatrixUnit(seed: number, unitIndex: number): number {
  const N = 10;
  const a = new Float64Array(N * N);
  const b = new Float64Array(N * N);
  let s = (seed ^ (unitIndex * 2654435761)) >>> 0;

  for (let i = 0; i < N * N; i++) {
    s = seededNext(s + i);
    a[i] = (s & 255) / 32;
    s = seededNext(s + i + 7);
    b[i] = (s & 255) / 32;
  }

  let sum = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      let cell = 0;
      for (let k = 0; k < N; k++) {
        cell += a[r * N + k] * b[k * N + c];
      }
      sum += cell;
    }
  }
  return Math.round(sum) | 0;
}

/**
 * Executes 1 unit of 'sort' work: builds and sorts a 320-element seeded array.
 */
function runSortUnit(seed: number, unitIndex: number): number {
  const LEN = 320;
  const arr = new Int32Array(LEN);
  let s = (seed ^ (unitIndex * 1597334677)) >>> 0;
  for (let i = 0; i < LEN; i++) {
    s = seededNext(s + i);
    arr[i] = s & 0xffff;
  }
  arr.sort();
  return (arr[0] ^ arr[LEN >> 1] ^ arr[LEN - 1]) | 0;
}

function executeUnits(
  kind: TaskKind,
  seed: number,
  fromUnit: number,
  toUnit: number
): number {
  let checksum = 0;
  for (let u = fromUnit; u < toUnit; u++) {
    let part = 0;
    if (kind === 'prime') {
      part = runPrimeUnit(seed, u);
    } else if (kind === 'matrix') {
      part = runMatrixUnit(seed, u);
    } else {
      part = runSortUnit(seed, u);
    }
    checksum = (checksum + part) | 0;
  }
  return checksum;
}

let readyLogged = false;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (!readyLogged) {
    readyLogged = true;
    console.debug('[task.worker] worker ready');
  }
  const msg = event.data;

  if (msg.type === 'warmup') {
    // Run 1 unit of each kind to warm JIT before timed makespan begins
    executeUnits('prime', 101, 0, 1);
    executeUnits('matrix', 202, 0, 1);
    executeUnits('sort', 303, 0, 1);
    const reply: WorkerResponse = { type: 'warmup_done' };
    self.postMessage(reply);
    return;
  }

  const results: WorkerItemResult[] = [];
  for (const item of msg.items) {
    const startAbsMs = performance.timeOrigin + performance.now();
    const checksum = executeUnits(item.kind, item.seed, item.fromUnit, item.toUnit);
    const endAbsMs = performance.timeOrigin + performance.now();

    results.push({
      taskId: item.taskId,
      workerId: msg.workerId,
      kind: item.kind,
      fromUnit: item.fromUnit,
      toUnit: item.toUnit,
      sliceIndex: item.sliceIndex,
      stolen: item.stolen,
      startAbsMs,
      endAbsMs,
      checksum,
    });
  }

  const reply: WorkerResponse = {
    type: 'batch_done',
    workerId: msg.workerId,
    results,
  };
  self.postMessage(reply);
};

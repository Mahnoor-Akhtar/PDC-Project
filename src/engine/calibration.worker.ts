/**
 * Real CPU-bound Web Worker used to benchmark parallel multi-core speedup on this device.
 * Each worker checks a strided subset of integers so total work is divided evenly across N workers.
 */

export interface CalibrationWorkerRequest {
  workerId: number;
  workerCount: number;
  upperLimit: number;
}

export interface CalibrationWorkerResponse {
  workerId: number;
  startTime: number;
  endTime: number;
  durationMs: number;
  primesFound: number;
}

function isPrime(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  const limit = Math.sqrt(n);
  for (let d = 3; d <= limit; d += 2) {
    if (n % d === 0) return false;
  }
  return true;
}

let calReadyLogged = false;

self.onmessage = (event: MessageEvent<CalibrationWorkerRequest>) => {
  if (!calReadyLogged) {
    calReadyLogged = true;
    console.debug('[calibration.worker] worker ready');
  }
  const { workerId, workerCount, upperLimit } = event.data;
  const startTime = performance.now();

  let primesFound = 0;
  // Strided loop distributes small and large numbers equally across every worker
  for (let n = 2 + workerId; n <= upperLimit; n += workerCount) {
    if (isPrime(n)) {
      primesFound++;
    }
  }

  const endTime = performance.now();
  const durationMs = endTime - startTime;

  const reply: CalibrationWorkerResponse = {
    workerId,
    startTime,
    endTime,
    durationMs,
    primesFound,
  };

  self.postMessage(reply);
};

/**
 * Real browser & hardware capability detection for the Home screen and Simulator.
 * All browser API accesses are wrapped defensively so unsupported environments fail gracefully.
 */

export interface SystemInfo {
  logicalCores: number;
  coresEstimated: boolean;
  deviceMemoryGB: number | null;
  platform: string;
  browser: string;
  userAgent: string;
  timerResolutionMs: number | null;
  performanceNowSupported: boolean;
  requestAnimationFrameSupported: boolean;
  workersSupported: boolean;
  sharedArrayBufferSupported: boolean;
  crossOriginIsolated: boolean;
}

interface NavigatorUAData {
  platform?: string;
  brands?: Array<{ brand: string; version: string }>;
}

/**
 * Measures the smallest positive non-zero delta of performance.now() over ~1000 calls.
 * This shows the browser's high-resolution timer granularity (useful for metrics accuracy).
 */
function measureTimerResolution(): { supported: boolean; resolutionMs: number | null } {
  try {
    if (typeof performance === 'undefined' || typeof performance.now !== 'function') {
      return { supported: false, resolutionMs: null };
    }

    let minDelta = Infinity;
    let prev = performance.now();

    for (let i = 0; i < 1000; i++) {
      const now = performance.now();
      const delta = now - prev;
      if (delta > 0 && delta < minDelta) {
        minDelta = delta;
      }
      prev = now;
    }

    return {
      supported: true,
      resolutionMs: Number.isFinite(minDelta) ? Number(minDelta.toFixed(4)) : 0.1,
    };
  } catch {
    return { supported: false, resolutionMs: null };
  }
}

/**
 * Parses readable browser and OS names from navigator.userAgentData or fallback userAgent.
 */
function parsePlatformAndBrowser(): { platform: string; browser: string; userAgent: string } {
  let userAgent = 'Unknown';
  let platform = 'Unknown OS';
  let browser = 'Unknown Browser';

  try {
    userAgent = navigator.userAgent || 'Unknown';
    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;

    if (uaData?.platform) {
      platform = uaData.platform;
    } else if (/Windows/i.test(userAgent)) {
      platform = 'Windows';
    } else if (/Mac OS X|Macintosh/i.test(userAgent)) {
      platform = 'macOS';
    } else if (/Linux/i.test(userAgent)) {
      platform = 'Linux';
    } else if (/Android/i.test(userAgent)) {
      platform = 'Android';
    } else if (/iPhone|iPad|iPod/i.test(userAgent)) {
      platform = 'iOS';
    }

    if (uaData?.brands && uaData.brands.length > 0) {
      const meaningful = uaData.brands.find(
        (b) => !/Not.?A.?Brand|Chromium/i.test(b.brand)
      ) || uaData.brands[0];
      browser = `${meaningful.brand} ${meaningful.version}`;
    } else if (/Edg\/([\d.]+)/.test(userAgent)) {
      browser = `Edge ${RegExp.$1.split('.')[0]}`;
    } else if (/Chrome\/([\d.]+)/.test(userAgent)) {
      browser = `Chrome ${RegExp.$1.split('.')[0]}`;
    } else if (/Firefox\/([\d.]+)/.test(userAgent)) {
      browser = `Firefox ${RegExp.$1.split('.')[0]}`;
    } else if (/Version\/([\d.]+).*Safari/.test(userAgent)) {
      browser = `Safari ${RegExp.$1}`;
    }
  } catch {
    // Keep safe defaults
  }

  return { platform, browser, userAgent };
}

/**
 * Detects real hardware cores, memory, worker support, isolation, and timer precision.
 */
export function detectSystem(): SystemInfo {
  let logicalCores = 4;
  let coresEstimated = true;

  try {
    const rawCores = navigator.hardwareConcurrency;
    if (typeof rawCores === 'number' && Number.isFinite(rawCores) && rawCores >= 1) {
      logicalCores = Math.floor(rawCores);
      coresEstimated = false;
    }
  } catch {
    // Fallback to 4 estimated cores
  }

  let deviceMemoryGB: number | null = null;
  try {
    const rawMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof rawMem === 'number' && Number.isFinite(rawMem) && rawMem > 0) {
      deviceMemoryGB = rawMem;
    }
  } catch {
    deviceMemoryGB = null;
  }

  const { platform, browser, userAgent } = parsePlatformAndBrowser();
  const { supported: performanceNowSupported, resolutionMs: timerResolutionMs } =
    measureTimerResolution();

  let workersSupported = false;
  let sharedArrayBufferSupported = false;
  let crossOriginIsolated = false;
  let requestAnimationFrameSupported = false;

  try {
    workersSupported = typeof Worker !== 'undefined';
  } catch {
    workersSupported = false;
  }

  try {
    sharedArrayBufferSupported = typeof SharedArrayBuffer !== 'undefined';
  } catch {
    sharedArrayBufferSupported = false;
  }

  try {
    crossOriginIsolated = Boolean(window.crossOriginIsolated);
  } catch {
    crossOriginIsolated = false;
  }

  try {
    requestAnimationFrameSupported = typeof requestAnimationFrame === 'function';
  } catch {
    requestAnimationFrameSupported = false;
  }

  return {
    logicalCores,
    coresEstimated,
    deviceMemoryGB,
    platform,
    browser,
    userAgent,
    timerResolutionMs,
    performanceNowSupported,
    requestAnimationFrameSupported,
    workersSupported,
    sharedArrayBufferSupported,
    crossOriginIsolated,
  };
}

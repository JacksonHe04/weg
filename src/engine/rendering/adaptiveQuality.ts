interface QualityPolicy {
  windowMs: number;
  warmupMs: number;
  maxGapMs: number;
  lowFps: number;
  criticalFps: number;
  highFps: number;
  slowWindows: number;
  fastWindows: number;
  recoveryDelayMs: number;
}

/**
 * Returns a step in a highest-to-lowest quality table. The caller owns the tier
 * and renderer, including bounds and context restoration. A hidden sample
 * (undefined timestamp) discards only the partial window, not previous streaks.
 */
export function createQualitySampler(createdAt: number, policy: QualityPolicy) {
  let lastTickMs = 0;
  let winStartMs = 0;
  let winFrames = 0;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  let lastDowngradeAt = -Infinity;

  return function sample(now: number | undefined, canUpgrade: boolean): -1 | 0 | 1 {
    if (now === undefined) {
      winStartMs = 0;
      winFrames = 0;
      lastTickMs = 0;
      return 0;
    }
    if (!lastTickMs) {
      lastTickMs = now;
      winStartMs = now;
      winFrames = 1;
      return 0;
    }
    const gap = now - lastTickMs;
    lastTickMs = now;
    if (gap > policy.maxGapMs) {
      winStartMs = now;
      winFrames = 1;
      return 0;
    }
    winFrames++;
    const winElapsed = now - winStartMs;
    if (winElapsed < policy.windowMs) return 0;

    const fps = (winFrames * 1000) / winElapsed;
    winStartMs = now;
    winFrames = 0;

    if (now - createdAt < policy.warmupMs) return 0;

    if (fps < policy.lowFps) {
      lowFpsStreak++;
      highFpsStreak = 0;
      if (lowFpsStreak >= policy.slowWindows || fps < policy.criticalFps) {
        lowFpsStreak = 0;
        // Even at the lowest tier a slow window postpones recovery.
        lastDowngradeAt = now;
        return 1;
      }
    } else if (fps >= policy.highFps && canUpgrade && now - lastDowngradeAt >= policy.recoveryDelayMs) {
      highFpsStreak++;
      lowFpsStreak = 0;
      if (highFpsStreak >= policy.fastWindows) {
        highFpsStreak = 0;
        return -1;
      }
    } else {
      lowFpsStreak = 0;
      highFpsStreak = 0;
    }
    return 0;
  };
}

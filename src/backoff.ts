/**
 * Computes the delay (in ms) before the next retry attempt.
 *
 * @param attempt - 1-based attempt number that just failed (1 = first failure)
 * @param initialDelay - base delay in ms
 * @param backoff - whether to apply exponential growth (2^n)
 * @param maxDelay - hard cap on the computed delay
 * @param jitter - if true, applies +/-  up to 20% randomization to avoid thundering herd
 */
export function computeDelay(
  attempt: number,
  initialDelay: number,
  backoff: boolean,
  maxDelay: number,
  jitter = false,
): number {
  const raw = backoff ? initialDelay * 2 ** (attempt - 1) : initialDelay;
  const capped = Math.min(raw, maxDelay);

  if (!jitter) return capped;

  const jitterFactor = 0.8 + Math.random() * 0.4; // 0.8x - 1.2x
  return Math.min(Math.round(capped * jitterFactor), maxDelay);
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Aborted'));
    }

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

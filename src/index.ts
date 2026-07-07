import { computeDelay, sleep } from './backoff';

export interface RetryOptions {
  /** Max number of retry attempts after the initial call. Default: 3 */
  retries?: number;
  /** Initial delay in ms before the first retry. Default: 200 */
  delay?: number;
  /** Apply exponential backoff (delay * 2^attempt). Default: false */
  backoff?: boolean;
  /** Hard cap on any computed delay, in ms. Default: 30_000 */
  maxDelay?: number;
  /** Randomize delay +/-20% to avoid thundering herd. Default: false */
  jitter?: boolean;
  /**
   * Decide whether a given error should trigger another retry.
   * Return false to abort immediately and throw. Default: () => true
   */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** Called before each retry attempt (attempt is 1-based, the attempt about to run). */
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
  /** Optional AbortSignal to cancel retries (aborts in-flight waits, not the fn itself). */
  signal?: AbortSignal;
}

export class RetryError extends Error {
  public readonly attempts: number;
  public readonly cause: unknown;
  public readonly errors: unknown[];

  constructor(message: string, attempts: number, errors: unknown[]) {
    super(message);
    this.name = 'RetryError';
    this.attempts = attempts;
    this.errors = errors;
    this.cause = errors[errors.length - 1];

    // Maintain proper prototype chain when compiled down to ES5 targets.
    Object.setPrototypeOf(this, RetryError.prototype);
  }
}

const DEFAULTS: Required<
  Pick<RetryOptions, 'retries' | 'delay' | 'backoff' | 'maxDelay' | 'jitter'>
> = {
  retries: 3,
  delay: 200,
  backoff: false,
  maxDelay: 30_000,
  jitter: false,
};

/**
 * Retries an async function until it resolves or the retry budget is exhausted.
 *
 * @param fn - the async operation to attempt. Receives the current attempt number (1-based).
 * @param options - retry configuration, see {@link RetryOptions}.
 * @returns the resolved value of `fn`
 * @throws {RetryError} when all attempts are exhausted, or the original error when
 *   `shouldRetry` returns false.
 */
export async function retry<T>(
  fn: (attempt: number) => T | Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const {
    retries = DEFAULTS.retries,
    delay = DEFAULTS.delay,
    backoff = DEFAULTS.backoff,
    maxDelay = DEFAULTS.maxDelay,
    jitter = DEFAULTS.jitter,
    shouldRetry = () => true,
    onRetry,
    signal,
  } = options;

  if (retries < 0 || !Number.isInteger(retries)) {
    throw new TypeError(`"retries" must be a non-negative integer, got ${retries}`);
  }
  if (delay < 0) {
    throw new TypeError(`"delay" must be a non-negative number, got ${delay}`);
  }

  const errors: unknown[] = [];
  const totalAttempts = retries + 1;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    if (signal?.aborted) {
      throw signal.reason ?? new Error('Retry aborted');
    }

    try {
      return await fn(attempt);
    } catch (err) {
      errors.push(err);

      const isLastAttempt = attempt === totalAttempts;
      const retryAllowed = !isLastAttempt && shouldRetry(err, attempt);

      if (!retryAllowed) {
        if (isLastAttempt) {
          throw new RetryError(
            `Operation failed after ${attempt} attempt${attempt === 1 ? '' : 's'}: ${errorMessage(err)}`,
            attempt,
            errors,
          );
        }
        // shouldRetry rejected it explicitly — surface the original error, not wrapped.
        throw err;
      }

      const delayMs = computeDelay(attempt, delay, backoff, maxDelay, jitter);
      onRetry?.(err, attempt, delayMs);
      await sleep(delayMs, signal);
    }
  }

  // Unreachable, but keeps TS control-flow analysis happy.
  throw new RetryError('Retry loop exited unexpectedly', totalAttempts, errors);
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  try {
    return String(err);
  } catch {
    return 'Unknown error';
  }
}

export default retry;

interface RetryOptions {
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
declare class RetryError extends Error {
    readonly attempts: number;
    readonly cause: unknown;
    readonly errors: unknown[];
    constructor(message: string, attempts: number, errors: unknown[]);
}
/**
 * Retries an async function until it resolves or the retry budget is exhausted.
 *
 * @param fn - the async operation to attempt. Receives the current attempt number (1-based).
 * @param options - retry configuration, see {@link RetryOptions}.
 * @returns the resolved value of `fn`
 * @throws {RetryError} when all attempts are exhausted, or the original error when
 *   `shouldRetry` returns false.
 */
declare function retry<T>(fn: (attempt: number) => T | Promise<T>, options?: RetryOptions): Promise<T>;

export { RetryError, type RetryOptions, retry as default, retry };

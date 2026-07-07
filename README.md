# async-retry-lite

A lightweight, zero-dependency retry utility for async functions. Works in Node.js 16+ and modern browsers. Fully typed, tree-shakable, ~1KB gzipped.

## Installation

```bash
npm install async-retry-lite
```

## Quick start

```ts
import retry from 'async-retry-lite';

const data = await retry(
  async () => {
    const res = await fetch('https://api.example.com/data');
    if (!res.ok) throw new Error(`Request failed: ${res.status}`);
    return res.json();
  },
  { retries: 3, delay: 200, backoff: true, maxDelay: 2000 },
);
```

## API reference

### `retry(fn, options?)`

Retries `fn` until it resolves or the retry budget is exhausted.

**`fn`**: `(attempt: number) => T | Promise<T>`
The operation to attempt. Receives the current attempt number (1-based) — useful for logging or varying behavior per attempt.

**`options`**: `RetryOptions`

| Option | Type | Default | Description |
|---|---|---|---|
| `retries` | `number` | `3` | Number of retry attempts *after* the first call. Total calls = `retries + 1`. |
| `delay` | `number` | `200` | Base delay in ms before the first retry. |
| `backoff` | `boolean` | `false` | If `true`, delay grows exponentially: `delay * 2^(attempt-1)`. |
| `maxDelay` | `number` | `30000` | Hard cap on any computed delay, in ms. |
| `jitter` | `boolean` | `false` | Randomizes each delay ±20% to avoid synchronized retries ("thundering herd") across many clients. |
| `shouldRetry` | `(error, attempt) => boolean` | `() => true` | Return `false` to abort immediately — throws the original error, not wrapped. |
| `onRetry` | `(error, attempt, delayMs) => void` | — | Callback fired before each wait, useful for logging/metrics. |
| `signal` | `AbortSignal` | — | Cancels an in-progress wait. Does **not** cancel `fn` itself — that's the caller's responsibility (e.g. pass the signal into `fetch`). |

**Returns:** `Promise<T>` — resolves with `fn`'s return value.

**Throws:**
- `RetryError` — when all attempts are exhausted. Has `.attempts` (number of calls made), `.errors` (array of every error thrown, in order), and `.cause` (the last error, matching the standard `Error.cause` convention).
- The original error — when `shouldRetry` returns `false` before the retry budget is exhausted, or when the `AbortSignal` fires.

### `RetryError`

```ts
class RetryError extends Error {
  attempts: number;   // total attempts made
  errors: unknown[];  // every error thrown, in order
  cause: unknown;     // the last error (same as errors.at(-1))
}
```

## Usage examples

### Only retry server errors, not client errors

```ts
import retry from 'async-retry-lite';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const result = await retry(
  async () => {
    const res = await fetch('https://api.example.com/orders');
    if (!res.ok) throw new HttpError(res.status, res.statusText);
    return res.json();
  },
  {
    retries: 5,
    delay: 300,
    backoff: true,
    jitter: true,
    shouldRetry: (err) => err instanceof HttpError ? err.status >= 500 : true,
  },
);
```

### Cancelling retries with `AbortController`

```ts
const controller = new AbortController();
setTimeout(() => controller.abort(new Error('User navigated away')), 5000);

await retry(fetchSomething, { retries: 10, backoff: true, signal: controller.signal });
```

### Inspecting failures

```ts
import retry, { RetryError } from 'async-retry-lite';

try {
  await retry(unreliableOperation, { retries: 2 });
} catch (err) {
  if (err instanceof RetryError) {
    console.error(`Failed after ${err.attempts} attempts`);
    console.error('All errors:', err.errors);
  }
}
```

## Edge cases & best practices

- **Rate limiting (HTTP 429):** combine `backoff: true` with `jitter: true`. Jitter prevents many clients from retrying in lockstep and re-triggering the same rate limit. If the API returns a `Retry-After` header, prefer honoring that value over the built-in backoff — read it in your `fn` and `throw` a custom error that your `shouldRetry`/timing logic accounts for.
- **Non-retryable errors:** validation errors, 4xx responses, auth failures, and malformed-request errors usually shouldn't be retried — retrying won't change the outcome and just wastes time. Use `shouldRetry` to filter these out explicitly rather than retrying everything.
- **Idempotency:** only retry operations that are safe to run more than once. A `GET` is safe by default; a `POST` that creates a resource may create duplicates unless the backend supports idempotency keys.
- **Infinite loops:** `retries` is always a finite, required bound — there is no "retry forever" mode by design. If you need long-running retry behavior, wrap `retry()` calls with your own outer loop and add your own circuit breaker/kill switch.
- **Distinguishing timeouts from failures:** wrap your own timeout around `fn` (e.g. with `AbortController` in `fetch`) — this library governs the retry loop, not any single attempt's duration.
- **Total time budget:** `retries=5, delay=200, backoff=true, maxDelay=2000` gives worst-case delays of `200, 400, 800, 1600, 2000` ≈ 5s of waiting alone, before attempt latency. Size `retries`/`maxDelay` around your caller's actual timeout budget (e.g. an HTTP request handler, a CLI command).

## Design decisions

- **Zero dependencies, single responsibility.** The whole library is two small modules (`index.ts` for the retry loop, `backoff.ts` for delay math) — no logging, no HTTP client, no circuit breaker. Compose those in userland via `shouldRetry`/`onRetry`.
- **Dual ESM/CJS build via `tsup`**, with `sideEffects: false` so bundlers can tree-shake it out entirely if unused.
- **`shouldRetry` failures are not wrapped.** If you explicitly say "don't retry this," you get your original error back untouched — no `RetryError` wrapper to unwrap in application code that doesn't care about retry metadata.
- **`RetryError` only appears when the budget is genuinely exhausted**, and it carries the full error history (`errors[]`) rather than just the last one, since intermittent failures (e.g. a flaky network) often look different attempt-to-attempt and that's useful for debugging.
- **`AbortSignal` only cancels the wait, not `fn`.** Cancelling an in-flight request is inherently specific to what `fn` does (a `fetch` call, a DB query) — this library stays out of that and just makes sure it doesn't schedule pointless further waits.

## License

MIT

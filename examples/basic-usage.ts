import retry, { RetryError } from '../src/index';

// --- Example 1: basic fetch retry ---------------------------------------
async function fetchExample() {
  const data = await retry(
    async () => {
      const res = await fetch('https://api.example.com/data');
      if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
      return res.json();
    },
    {
      retries: 3,
      delay: 200,
      backoff: true,
      maxDelay: 2000,
      jitter: true,
    },
  );

  return data;
}

// --- Example 2: conditional retry (don't retry on 4xx) -------------------
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function conditionalRetryExample() {
  return retry(
    async () => {
      const res = await fetch('https://api.example.com/orders');
      if (!res.ok) throw new HttpError(res.status, res.statusText);
      return res.json();
    },
    {
      retries: 5,
      delay: 300,
      backoff: true,
      shouldRetry: (err) => {
        // Only retry on 5xx / network errors, never on 4xx client errors.
        if (err instanceof HttpError) return err.status >= 500;
        return true;
      },
      onRetry: (err, attempt, delayMs) => {
        console.warn(`Attempt ${attempt} failed, retrying in ${delayMs}ms:`, err);
      },
    },
  );
}

// --- Example 3: aborting retries early with AbortController ---------------
async function abortableExample() {
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error('User cancelled')), 1000);

  return retry(
    async () => {
      const res = await fetch('https://api.example.com/slow-endpoint');
      if (!res.ok) throw new Error('Not ok');
      return res.json();
    },
    { retries: 10, delay: 500, backoff: true, signal: controller.signal },
  );
}

// --- Example 4: handling the final RetryError -----------------------------
async function errorHandlingExample() {
  try {
    return await retry(async () => {
      throw new Error('Database connection refused');
    }, { retries: 2, delay: 100 });
  } catch (err) {
    if (err instanceof RetryError) {
      console.error(`Gave up after ${err.attempts} attempts.`);
      console.error('All errors:', err.errors);
    }
    throw err;
  }
}

export { fetchExample, conditionalRetryExample, abortableExample, errorHandlingExample };

/**
 * Minimal manual test runner — no framework required.
 * Run with: npx ts-node test/test.ts   (or `npm test`)
 */
import retry, { RetryError } from '../src/index';

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`❌ ${name}`);
    console.error(err);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  await check('resolves immediately when fn succeeds on first try', async () => {
    let calls = 0;
    const result = await retry(async () => {
      calls++;
      return 'ok';
    });
    assert(result === 'ok', 'result should be "ok"');
    assert(calls === 1, 'fn should be called exactly once');
  });

  await check('retries the configured number of times then succeeds', async () => {
    let calls = 0;
    const result = await retry(
      async () => {
        calls++;
        if (calls < 3) throw new Error('not yet');
        return 'success';
      },
      { retries: 5, delay: 1 },
    );
    assert(result === 'success', 'should eventually succeed');
    assert(calls === 3, `expected 3 calls, got ${calls}`);
  });

  await check('throws RetryError after exhausting all retries', async () => {
    let calls = 0;
    try {
      await retry(
        async () => {
          calls++;
          throw new Error('always fails');
        },
        { retries: 2, delay: 1 },
      );
      throw new Error('should not reach here');
    } catch (err) {
      assert(err instanceof RetryError, 'should throw RetryError');
      assert(calls === 3, `expected 3 calls (1 + 2 retries), got ${calls}`);
      assert((err as RetryError).attempts === 3, 'attempts should be 3');
      assert((err as RetryError).errors.length === 3, 'should collect all 3 errors');
    }
  });

  await check('shouldRetry(false) aborts immediately with original error', async () => {
    let calls = 0;
    try {
      await retry(
        async () => {
          calls++;
          throw new Error('non-retryable');
        },
        { retries: 5, delay: 1, shouldRetry: () => false },
      );
      throw new Error('should not reach here');
    } catch (err) {
      assert(calls === 1, `expected exactly 1 call, got ${calls}`);
      assert(!(err instanceof RetryError), 'should throw the original error, not RetryError');
      assert((err as Error).message === 'non-retryable', 'should preserve original message');
    }
  });

  await check('respects maxDelay cap with exponential backoff', async () => {
    const delays: number[] = [];
    let calls = 0;
    try {
      await retry(
        async () => {
          calls++;
          throw new Error('fail');
        },
        {
          retries: 4,
          delay: 100,
          backoff: true,
          maxDelay: 300,
          onRetry: (_err, _attempt, delayMs) => delays.push(delayMs),
        },
      );
    } catch {
      // expected to exhaust retries
    }
    assert(delays.every((d) => d <= 300), `all delays should be <= 300, got ${delays}`);
    assert(delays[0] === 100, `first delay should be 100, got ${delays[0]}`);
  });

  await check('AbortSignal cancels an in-progress wait', async () => {
    const controller = new AbortController();
    let calls = 0;
    const promise = retry(
      async () => {
        calls++;
        throw new Error('fail');
      },
      { retries: 10, delay: 50, signal: controller.signal },
    );

    setTimeout(() => controller.abort(new Error('cancelled by test')), 10);

    try {
      await promise;
      throw new Error('should not reach here');
    } catch (err) {
      assert((err as Error).message === 'cancelled by test', 'should surface abort reason');
      assert(calls <= 2, `should stop quickly after abort, got ${calls} calls`);
    }
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main();

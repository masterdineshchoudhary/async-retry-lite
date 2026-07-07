"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  RetryError: () => RetryError,
  default: () => index_default,
  retry: () => retry
});
module.exports = __toCommonJS(index_exports);

// src/backoff.ts
function computeDelay(attempt, initialDelay, backoff, maxDelay, jitter = false) {
  const raw = backoff ? initialDelay * 2 ** (attempt - 1) : initialDelay;
  const capped = Math.min(raw, maxDelay);
  if (!jitter) return capped;
  const jitterFactor = 0.8 + Math.random() * 0.4;
  return Math.min(Math.round(capped * jitterFactor), maxDelay);
}
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Aborted"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// src/index.ts
var RetryError = class _RetryError extends Error {
  constructor(message, attempts, errors) {
    super(message);
    this.name = "RetryError";
    this.attempts = attempts;
    this.errors = errors;
    this.cause = errors[errors.length - 1];
    Object.setPrototypeOf(this, _RetryError.prototype);
  }
};
var DEFAULTS = {
  retries: 3,
  delay: 200,
  backoff: false,
  maxDelay: 3e4,
  jitter: false
};
async function retry(fn, options = {}) {
  const {
    retries = DEFAULTS.retries,
    delay = DEFAULTS.delay,
    backoff = DEFAULTS.backoff,
    maxDelay = DEFAULTS.maxDelay,
    jitter = DEFAULTS.jitter,
    shouldRetry = () => true,
    onRetry,
    signal
  } = options;
  if (retries < 0 || !Number.isInteger(retries)) {
    throw new TypeError(`"retries" must be a non-negative integer, got ${retries}`);
  }
  if (delay < 0) {
    throw new TypeError(`"delay" must be a non-negative number, got ${delay}`);
  }
  const errors = [];
  const totalAttempts = retries + 1;
  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    if (signal?.aborted) {
      throw signal.reason ?? new Error("Retry aborted");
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
            `Operation failed after ${attempt} attempt${attempt === 1 ? "" : "s"}: ${errorMessage(err)}`,
            attempt,
            errors
          );
        }
        throw err;
      }
      const delayMs = computeDelay(attempt, delay, backoff, maxDelay, jitter);
      onRetry?.(err, attempt, delayMs);
      await sleep(delayMs, signal);
    }
  }
  throw new RetryError("Retry loop exited unexpectedly", totalAttempts, errors);
}
function errorMessage(err) {
  if (err instanceof Error) return err.message;
  try {
    return String(err);
  } catch {
    return "Unknown error";
  }
}
var index_default = retry;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  RetryError,
  retry
});

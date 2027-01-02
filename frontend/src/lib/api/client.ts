import { getApiBaseUrl } from "@/lib/env";

export const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

const SERVER_RETRY_DEFAULTS = {
  maxRetries: 2,
  baseDelayMs: 600,
  maxDelayMs: 2500,
  attemptTimeoutMs: 4500,
  maxTotalTimeoutMs: 9500,
} as const;

const BROWSER_RETRY_DEFAULTS = {
  maxRetries: 4,
  baseDelayMs: 1500,
  maxDelayMs: 6000,
  attemptTimeoutMs: 10000,
  maxTotalTimeoutMs: 35000,
} as const;

export interface ApiRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  attemptTimeoutMs?: number;
  /** Backwards-compatible alias for attemptTimeoutMs. */
  timeoutMs?: number;
  maxTotalTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
}

export interface BackendErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

export class BackendApiError extends Error {
  readonly status: number | null;
  readonly code: string | null;
  readonly isTransient: boolean;

  constructor(
    message: string,
    options: {
      status?: number | null;
      code?: string | null;
      isTransient?: boolean;
      cause?: unknown;
    } = {}
  ) {
    super(
      message,
      options.cause !== undefined ? { cause: options.cause } : undefined
    );
    this.name = "BackendApiError";
    this.status = options.status ?? null;
    this.code = options.code ?? null;
    this.isTransient = Boolean(options.isTransient);
  }
}

export function isTransientBackendError(err: unknown): boolean {
  if (err instanceof BackendApiError) {
    return err.isTransient;
  }
  if (err instanceof Error) {
    return (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      err instanceof TypeError
    );
  }
  return false;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getDefaultRetryConfig() {
  return typeof window === "undefined"
    ? SERVER_RETRY_DEFAULTS
    : BROWSER_RETRY_DEFAULTS;
}

async function parseErrorResponse(response: Response): Promise<{
  message: string;
  code: string | null;
  isTransient: boolean;
}> {
  const isTransient = TRANSIENT_HTTP_STATUSES.has(response.status);
  let message = isTransient
    ? `Backend service temporarily unavailable (${response.status}).`
    : `Request failed (${response.status})`;
  let code: string | null = null;

  try {
    const errBody = (await response.json()) as BackendErrorBody;
    if (errBody.error?.message) {
      message = errBody.error.message;
    }
    if (errBody.error?.code) {
      code = errBody.error.code;
    }
  } catch {
    // Non-JSON upstream proxy responses (e.g. Render 502 HTML/text) use the fallback message.
  }

  return { message, code, isTransient };
}

export interface ApiRequestInit extends RequestInit {
  accessToken?: string | null;
}

/**
 * Perform a backend HTTP request with bounded cold-start retries for safe
 * idempotent reads (GET/HEAD) and strict total timeout limits.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestInit = {},
  retryOptions?: ApiRetryOptions
): Promise<T> {
  const { accessToken, headers: customHeaders, ...fetchOptions } = options;
  const method = (fetchOptions.method ?? "GET").toUpperCase();
  const isIdempotentRead = method === "GET" || method === "HEAD";

  const defaults = getDefaultRetryConfig();
  const maxRetries = isIdempotentRead
    ? Math.max(0, retryOptions?.maxRetries ?? defaults.maxRetries)
    : 0;
  const baseDelayMs = Math.max(
    0,
    retryOptions?.baseDelayMs ?? defaults.baseDelayMs
  );
  const maxDelayMs = Math.max(
    baseDelayMs,
    retryOptions?.maxDelayMs ?? defaults.maxDelayMs
  );
  const attemptTimeoutMs = Math.max(
    0,
    retryOptions?.attemptTimeoutMs ??
      retryOptions?.timeoutMs ??
      defaults.attemptTimeoutMs
  );
  const maxTotalTimeoutMs = Math.max(
    0,
    retryOptions?.maxTotalTimeoutMs ?? defaults.maxTotalTimeoutMs
  );

  const fetchFn = retryOptions?.fetchImpl ?? fetch;
  const sleepFn = retryOptions?.sleepImpl ?? defaultSleep;
  const nowFn = retryOptions?.nowImpl ?? Date.now;

  const isFormDataBody =
    typeof FormData !== "undefined" && fetchOptions.body instanceof FormData;

  const headers = new Headers(customHeaders);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (!isFormDataBody && !headers.has("Content-Type") && fetchOptions.body) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const startTime = nowFn();

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const elapsedMs = nowFn() - startTime;
    const remainingMs =
      maxTotalTimeoutMs > 0 ? maxTotalTimeoutMs - elapsedMs : Infinity;

    if (attempt > 0 && remainingMs <= 0) {
      break;
    }

    const effectiveTimeoutMs =
      attemptTimeoutMs > 0
        ? Math.min(attemptTimeoutMs, remainingMs)
        : Number.isFinite(remainingMs)
          ? remainingMs
          : 0;

    const controller =
      effectiveTimeoutMs > 0 && !fetchOptions.signal
        ? new AbortController()
        : null;
    const timeoutId =
      controller !== null
        ? setTimeout(() => controller.abort(), effectiveTimeoutMs)
        : null;

    try {
      const response = await fetchFn(`${getApiBaseUrl()}${path}`, {
        ...fetchOptions,
        headers,
        cache: "no-store",
        signal: fetchOptions.signal ?? controller?.signal,
      });

      if (response.ok) {
        return (await response.json()) as T;
      }

      const parsed = await parseErrorResponse(response);
      const apiError = new BackendApiError(parsed.message, {
        status: response.status,
        code: parsed.code,
        isTransient: parsed.isTransient,
      });

      if (!parsed.isTransient || attempt >= maxRetries) {
        throw apiError;
      }

      const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const postAttemptRemainingMs =
        maxTotalTimeoutMs > 0
          ? maxTotalTimeoutMs - (nowFn() - startTime)
          : Infinity;

      if (delayMs >= postAttemptRemainingMs) {
        throw apiError;
      }

      await sleepFn(delayMs);
    } catch (err: unknown) {
      if (err instanceof BackendApiError) {
        throw err;
      }

      if (fetchOptions.signal?.aborted) {
        throw err;
      }

      const isAbort = err instanceof Error && err.name === "AbortError";
      const isBrowserNetworkFailure =
        typeof window !== "undefined" &&
        err instanceof TypeError &&
        /failed to fetch|load failed|networkerror/i.test(err.message);
      const networkError = new BackendApiError(
        isAbort
          ? "Request timed out while waking up Chefora's kitchen."
          : isBrowserNetworkFailure
            ? "Could not reach the Chefora kitchen server — it may be waking up. Please try again in a few seconds."
            : err instanceof Error
              ? err.message
              : "Unable to reach the Chefora backend.",
        {
          status: null,
          isTransient: true,
          cause: err,
        }
      );

      if (attempt >= maxRetries) {
        throw networkError;
      }

      const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const postAttemptRemainingMs =
        maxTotalTimeoutMs > 0
          ? maxTotalTimeoutMs - (nowFn() - startTime)
          : Infinity;

      if (delayMs >= postAttemptRemainingMs) {
        throw networkError;
      }

      await sleepFn(delayMs);
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  throw new BackendApiError(
    "The Chefora backend is taking longer than expected to wake up. Please try again.",
    {
      status: null,
      isTransient: true,
    }
  );
}

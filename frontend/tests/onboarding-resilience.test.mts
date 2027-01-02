import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { apiRequest } from "@/lib/api/client";
import {
  attemptOnboardingRecovery,
  BackendApiError,
  completeOnboarding,
  fetchMe,
  isTransientBackendError,
  updatePreferences,
  type MeResponse,
  type OnboardingPayload,
} from "@/lib/api/profile";
import { env, getApiBaseUrl } from "@/lib/env";

const SAMPLE_ME: MeResponse = {
  profile: {
    id: "user-123",
    email: "chef@example.com",
    display_name: "Chef Test",
    onboarding_completed: false,
    created_at: "2027-01-01T00:00:00Z",
    updated_at: "2027-01-01T00:00:00Z",
  },
  preferences: {
    user_id: "user-123",
    dietary_preferences: ["Vegetarian"],
    allergies: ["Peanuts"],
    cooking_preferences: {
      skill_level: "beginner",
      max_cook_time_minutes: 30,
      preferred_cuisines: ["Italian"],
    },
    default_servings: 2,
    created_at: "2027-01-01T00:00:00Z",
    updated_at: "2027-01-01T00:00:00Z",
  },
};

const ONBOARDING_PAYLOAD: OnboardingPayload = {
  display_name: "Chef Test",
  dietary_preferences: ["Vegetarian"],
  allergies: ["Peanuts"],
  cooking_preferences: {
    skill_level: "beginner",
    max_cook_time_minutes: 30,
    preferred_cuisines: ["Italian"],
  },
  default_servings: 2,
};

const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  API_INTERNAL_BASE_URL: process.env.API_INTERNAL_BASE_URL,
};

function restoreEnv(): void {
  const mutableEnv = process.env as Record<string, string | undefined>;
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete mutableEnv[key];
    } else {
      mutableEnv[key] = value;
    }
  }
}

describe("production environment URL validation", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("blocks localhost API URLs on server-side production requests", () => {
    const mutableEnv = process.env as Record<string, string | undefined>;
    mutableEnv.NODE_ENV = "production";
    mutableEnv.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
    delete mutableEnv.NEXT_PUBLIC_API_URL;
    mutableEnv.API_INTERNAL_BASE_URL = "http://127.0.0.1:8000";

    assert.equal(env.apiBaseUrl, "https://chefmateai-o6jb.onrender.com");
    assert.equal(getApiBaseUrl(), "https://chefmateai-o6jb.onrender.com");
  });

  it("preserves explicit HTTPS backend URLs in production", () => {
    const mutableEnv = process.env as Record<string, string | undefined>;
    mutableEnv.NODE_ENV = "production";
    mutableEnv.NEXT_PUBLIC_API_BASE_URL = "https://api.chefora.example.com/";
    delete mutableEnv.API_INTERNAL_BASE_URL;

    assert.equal(env.apiBaseUrl, "https://api.chefora.example.com");
    assert.equal(getApiBaseUrl(), "https://api.chefora.example.com");
  });

  it("preserves localhost IPv4 rewrite in local development", () => {
    const mutableEnv = process.env as Record<string, string | undefined>;
    mutableEnv.NODE_ENV = "development";
    mutableEnv.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
    delete mutableEnv.API_INTERNAL_BASE_URL;

    assert.equal(env.apiBaseUrl, "http://localhost:8000");
    assert.equal(getApiBaseUrl(), "http://127.0.0.1:8000");
  });
});

describe("resilient profile API retries", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("retries transient 502/503/504 GET responses with exponential backoff and recovers", async () => {
    const delays: number[] = [];
    let calls = 0;

    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response("Bad Gateway", { status: 502 });
      }
      if (calls === 2) {
        return new Response("Service Unavailable", { status: 503 });
      }
      return new Response(JSON.stringify(SAMPLE_ME), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const me = await fetchMe("valid-token", {
      maxRetries: 2,
      baseDelayMs: 50,
      timeoutMs: 1000,
      fetchImpl: fakeFetch,
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
    });

    assert.equal(calls, 3);
    assert.deepEqual(delays, [50, 100]);
    assert.equal(me.profile.id, "user-123");
  });

  it("retries transient network failures and surfaces BackendApiError once exhausted", async () => {
    const delays: number[] = [];
    let calls = 0;

    const fakeFetch: typeof fetch = async () => {
      calls += 1;
      throw new TypeError("fetch failed");
    };

    await assert.rejects(
      () =>
        fetchMe("valid-token", {
          maxRetries: 2,
          baseDelayMs: 25,
          timeoutMs: 1000,
          fetchImpl: fakeFetch,
          sleepImpl: async (ms) => {
            delays.push(ms);
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof BackendApiError);
        assert.equal(err.status, null);
        assert.equal(err.isTransient, true);
        assert.equal(isTransientBackendError(err), true);
        assert.equal(err.message, "fetch failed");
        return true;
      }
    );

    assert.equal(calls, 3);
    assert.deepEqual(delays, [25, 50]);
  });

  it("does not retry 400/401/403/404/422 permanent 4xx errors", async () => {
    for (const status of [400, 401, 403, 404, 422]) {
      let calls = 0;
      const fakeFetch: typeof fetch = async () => {
        calls += 1;
        return new Response(
          JSON.stringify({
            error: {
              code: `http_${status}`,
              message: `Rejected (${status})`,
            },
          }),
          { status, headers: { "Content-Type": "application/json" } }
        );
      };

      await assert.rejects(
        () =>
          fetchMe("token", {
            maxRetries: 3,
            baseDelayMs: 10,
            timeoutMs: 1000,
            fetchImpl: fakeFetch,
            sleepImpl: async () => undefined,
          }),
        (err: unknown) => {
          assert.ok(err instanceof BackendApiError);
          assert.equal(err.status, status);
          assert.equal(err.isTransient, false);
          assert.equal(err.message, `Rejected (${status})`);
          return true;
        }
      );

      assert.equal(calls, 1);
    }
  });

  it("stops retrying once maxTotalTimeoutMs budget is exhausted", async () => {
    let now = 0;
    let calls = 0;
    const delays: number[] = [];

    await assert.rejects(
      () =>
        apiRequest<MeResponse>(
          "/api/v1/me",
          { method: "GET", accessToken: "token" },
          {
            maxRetries: 5,
            baseDelayMs: 1000,
            maxDelayMs: 5000,
            attemptTimeoutMs: 2000,
            maxTotalTimeoutMs: 2500,
            nowImpl: () => now,
            sleepImpl: async (ms) => {
              delays.push(ms);
              now += ms;
            },
            fetchImpl: async () => {
              calls += 1;
              now += 400;
              return new Response("Bad Gateway", { status: 502 });
            },
          }
        ),
      (err: unknown) => err instanceof BackendApiError && err.status === 502
    );

    assert.equal(calls, 2);
    assert.deepEqual(delays, [1000]);
  });

  it("deduplicates concurrent in-flight fetchMe requests for the same token", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
      return new Response(JSON.stringify(SAMPLE_ME), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    try {
      const [first, second] = await Promise.all([
        fetchMe("shared-token"),
        fetchMe("shared-token"),
      ]);
      assert.equal(calls, 1);
      assert.equal(first.profile.id, "user-123");
      assert.equal(second.profile.id, "user-123");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("never auto-retries PUT onboarding/preferences mutations on 502", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("Bad Gateway", { status: 502 });
    }) as typeof fetch;

    try {
      await assert.rejects(
        () => completeOnboarding("valid-token", ONBOARDING_PAYLOAD),
        (err: unknown) => {
          assert.ok(err instanceof BackendApiError);
          assert.equal(err.status, 502);
          assert.equal(err.isTransient, true);
          return true;
        }
      );
      assert.equal(calls, 1);

      await assert.rejects(
        () => updatePreferences("valid-token", ONBOARDING_PAYLOAD),
        (err: unknown) => err instanceof BackendApiError && err.status === 502
      );
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("recovers onboarding profile after transient 502 without bypassing auth", async () => {
    const unauthOutcome = await attemptOnboardingRecovery({
      getAccessToken: async () => null,
      fetchProfile: async () => SAMPLE_ME,
    });
    assert.deepEqual(unauthOutcome, { status: "unauthenticated" });

    let attempts = 0;
    const readyOutcome = await attemptOnboardingRecovery({
      getAccessToken: async () => "user-jwt",
      fetchProfile: (token) =>
        fetchMe(token, {
          maxRetries: 2,
          baseDelayMs: 5,
          timeoutMs: 1000,
          sleepImpl: async () => undefined,
          fetchImpl: async () => {
            attempts += 1;
            if (attempts === 1) {
              return new Response("Bad Gateway", { status: 502 });
            }
            return new Response(JSON.stringify(SAMPLE_ME), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          },
        }),
    });
    assert.equal(attempts, 2);
    assert.equal(readyOutcome.status, "ready");
    if (readyOutcome.status === "ready") {
      assert.equal(readyOutcome.me.profile.id, "user-123");
    }

    const completedOutcome = await attemptOnboardingRecovery({
      getAccessToken: async () => "user-jwt",
      fetchProfile: async () => ({
        ...SAMPLE_ME,
        profile: { ...SAMPLE_ME.profile, onboarding_completed: true },
      }),
    });
    assert.deepEqual(completedOutcome, { status: "already_completed" });

    const settingsOutcome = await attemptOnboardingRecovery({
      getAccessToken: async () => "user-jwt",
      fetchProfile: async () => ({
        ...SAMPLE_ME,
        profile: { ...SAMPLE_ME.profile, onboarding_completed: true },
      }),
      allowCompleted: true,
    });
    assert.equal(settingsOutcome.status, "ready");
  });
});

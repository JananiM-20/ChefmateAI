"use client";

import { useEffect, useState } from "react";
import { fetchBackendHealth, type HealthResponse } from "@/lib/api/health";
import { env } from "@/lib/env";

type StatusState =
  | { state: "loading" }
  | { state: "ok"; data: HealthResponse }
  | { state: "error"; message: string };

export function BackendStatus() {
  const [result, setResult] = useState<StatusState>({ state: "loading" });

  useEffect(() => {
    let active = true;
    fetchBackendHealth()
      .then((data) => {
        if (active) setResult({ state: "ok", data });
      })
      .catch((err: unknown) => {
        if (active) {
          const message =
            err instanceof Error ? err.message : "Unable to reach backend API";
          setResult({ state: "error", message });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="journal-card rounded-2xl px-5 py-4 text-xs text-[#70463F]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full border border-[#70463F] ${
              result.state === "ok"
                ? "bg-[#70463F]"
                : result.state === "error"
                  ? "bg-[#D98289]"
                  : "bg-[#FFF5E9]"
            }`}
            aria-hidden="true"
          />
          <span className="font-display font-bold">Kitchen API Status</span>
          <span className="text-[#70463F]/75">({env.apiBaseUrl})</span>
        </div>

        {result.state === "loading" && (
          <span className="text-[#70463F]/75">Checking /api/v1/health...</span>
        )}
        {result.state === "error" && (
          <span className="font-semibold text-[#70463F] underline decoration-[#D98289] decoration-2">
            Backend unreachable: {result.message}
          </span>
        )}
        {result.state === "ok" && (
          <span className="font-semibold text-[#70463F]">
            Status: {result.data.status} &middot; {result.data.service} v
            {result.data.version} ({result.data.environment})
          </span>
        )}
      </div>

      {result.state === "ok" && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {Object.entries(result.data.integrations_configured).map(
            ([key, configured]) => (
              <span
                key={key}
                className={`rounded-full border border-[#70463F] px-2.5 py-0.5 text-[11px] font-semibold ${
                  configured
                    ? "bg-[#FFF5E9] text-[#70463F]"
                    : "bg-white text-[#70463F]/55"
                }`}
              >
                {key}: {configured ? "ready" : "off"}
              </span>
            )
          )}
        </div>
      )}
    </section>
  );
}

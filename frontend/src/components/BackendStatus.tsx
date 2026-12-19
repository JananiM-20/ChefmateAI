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
    <section className="rounded-lg border border-[#E7DFD3] bg-white p-4 text-sm text-[#1F1D1A]">
      <h2 className="font-semibold">Backend Health ({env.apiBaseUrl})</h2>
      {result.state === "loading" && (
        <p className="mt-2 text-[#5C554C]">Checking /api/v1/health...</p>
      )}
      {result.state === "error" && (
        <p className="mt-2 text-red-700">
          Backend unreachable: {result.message}
        </p>
      )}
      {result.state === "ok" && (
        <div className="mt-2 space-y-1">
          <p className="text-emerald-700">
            Status: {result.data.status} ({result.data.service} v
            {result.data.version}, {result.data.environment})
          </p>
          <p className="text-[#5C554C]">
            Configured integrations:{" "}
            {Object.entries(result.data.integrations_configured)
              .map(([key, configured]) => `${key}=${configured ? "yes" : "no"}`)
              .join(", ")}
          </p>
        </div>
      )}
    </section>
  );
}

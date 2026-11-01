import type { HelloResponse } from "./generated/system";

export async function fetchHello(signal?: AbortSignal): Promise<HelloResponse> {
  const response = await fetch("/api/v1/hello", {
    headers: { Accept: "application/json" },
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(8_000)])
      : AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Hello request failed: ${response.status}`);
  const data: unknown = await response.json();
  if (
    typeof data !== "object" ||
    data === null ||
    !("message" in data) ||
    typeof data.message !== "string" ||
    !("service" in data) ||
    typeof data.service !== "string"
  ) {
    throw new Error("Unexpected hello response");
  }
  return { message: data.message, service: data.service };
}

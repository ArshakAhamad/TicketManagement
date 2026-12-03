// Browser-side helpers for talking to the API.

import { mutate } from "swr";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  json?: unknown;
  body?: BodyInit | null;
}

export async function api<T = unknown>(url: string, options: RequestOptions = {}): Promise<T> {
  const { json, body, ...rest } = options;
  const headers = new Headers(rest.headers);
  let payload: BodyInit | null | undefined = body;
  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    payload = JSON.stringify(json);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...rest, headers, body: payload, credentials: "same-origin" });
  } catch {
    throw new ApiClientError(0, "Cannot reach the server. Check your connection and try again.");
  }

  let data: { error?: string } | null = null;
  try {
    data = await res.json();
  } catch {
    // not JSON; handled below
  }

  if (res.status === 401 && !url.startsWith("/api/auth/login")) {
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new ApiClientError(401, "Please sign in.");
  }
  if (!res.ok) throw new ApiClientError(res.status, data?.error ?? "Something went wrong. Please try again.");
  return data as T;
}

/** SWR fetcher. Adds the moment the data arrived so running timers can keep counting from there. */
export const fetcher = async <T = Record<string, unknown>>(url: string) => {
  const data = await api<T>(url);
  return { ...data, __fetchedAt: Date.now() } as T & { __fetchedAt: number };
};

/** Reload every ticket list and open ticket. */
export function refreshTickets() {
  return mutate((key) => typeof key === "string" && key.startsWith("/api/tickets"));
}

export function refreshTimer() {
  return mutate("/api/timer");
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong.";
}

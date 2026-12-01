import type { Job, JobRequest, JobResult, ProbeResult } from "@tuneporter/shared";

const configured = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const API_URL = configured || (import.meta.env.DEV ? "" : "http://localhost:3000");

export type ProbeOutcome =
  | { ok: true; result: ProbeResult }
  | { ok: false; reason: string; message: string };

async function json<T>(response: Response): Promise<T> {
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
  return parsed as T;
}

export async function probe(url: string): Promise<ProbeOutcome> {
  const response = await fetch(`${API_URL}/api/probe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  return json<ProbeOutcome>(response);
}

export async function createJob(request: JobRequest): Promise<string> {
  const response = await fetch(`${API_URL}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const body = await json<{ ok: boolean; id?: string; message?: string }>(response);
  if (!body.ok || !body.id) throw new Error(body.message ?? "Could not start the job.");
  return body.id;
}

export async function resumeJob(id: string): Promise<number> {
  const response = await fetch(`${API_URL}/api/jobs/${encodeURIComponent(id)}/resume`, {
    method: "POST",
  });
  const body = await json<{ ok: boolean; recovered?: number; message?: string }>(response);
  if (!body.ok) throw new Error(body.message ?? "Could not resume the job.");
  return body.recovered ?? 0;
}

export async function getJob(id: string): Promise<Job | null> {
  const response = await fetch(`${API_URL}/api/jobs/${encodeURIComponent(id)}`);
  if (!response.ok) return null;
  const body = await json<{ ok: boolean; job?: Job }>(response);
  return body.job ?? null;
}

export function downloadUrl(token: string): string {
  return `${API_URL}/api/files/${encodeURIComponent(token)}`;
}

export function eventUrl(id: string): string {
  return `${API_URL}/api/jobs/${encodeURIComponent(id)}/events`;
}

export interface Health {
  ok: boolean;
  ts: string;
  queue: { pending: number; active: number };
}

export async function getHealth(): Promise<Health | null> {
  try {
    const response = await fetch(`${API_URL}/api/health`);
    if (!response.ok) return null;
    const body = await json<Health>(response);
    return body.ok ? body : null;
  } catch {
    return null;
  }
}

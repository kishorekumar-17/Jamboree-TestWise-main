import { AppError } from "./errors";

/**
 * fetch + JSON with a readable error on non-2xx.
 * `label` names the upstream call for error messages. Request headers
 * (which carry credentials) are never included in the error text.
 */
export async function fetchJson<T>(
  url: string,
  init: RequestInit,
  label: string,
): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 300);
    throw new AppError(`${label} failed (${res.status}): ${body}`, 502);
  }
  return (await res.json()) as T;
}

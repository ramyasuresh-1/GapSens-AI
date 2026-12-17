import { environment } from "../../config/environment";
import type { ApiError } from "../../types";

const REQUEST_TIMEOUT_MS = 10000;

export class ApiClientError extends Error {
  public readonly error: ApiError;

  constructor(error: ApiError) {
    super(error.message);
    this.error = error;
    this.name = "ApiClientError";
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${environment.apiBaseUrl}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      signal: controller.signal,
    });
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message = typeof body === "object" && body !== null && "detail" in body ? String(body.detail) : "The request could not be completed.";
      throw new ApiClientError({ status: response.status, message, details: body });
    }
    return body as T;
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError({ status: 0, message: error instanceof DOMException && error.name === "AbortError" ? "The request timed out." : "The API is unavailable.", details: error });
  } finally {
    window.clearTimeout(timeout);
  }
}

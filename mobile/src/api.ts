import Constants from "expo-constants";

// Talks to the TenantHub website's API. After sign-in the app holds the same
// session token the website keeps in its cookie, and sends it as that cookie,
// so every API route checks the app user exactly like a browser user.

export const API_URL: string = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "https://www.tenant-hub.app";

export interface Session {
  token: string;
  cookieName: string;
  expiresAt: string;
  user: { id: string; name: string | null; role: "LANDLORD" | "STAFF" | "TENANT"; accountName: string | null };
}

let current: Session | null = null;
let onExpired: (() => void) | null = null;

export function setApiSession(s: Session | null) {
  current = s;
}
export function onSessionExpired(fn: () => void) {
  onExpired = fn;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Headers that sign a request (also used for private images like payment proofs). */
export function authHeaders(): Record<string, string> {
  return current ? { Cookie: `${current.cookieName}=${current.token}` } : {};
}

export const fileUrl = (path: string) => (path.startsWith("http") ? path : `${API_URL}${path}`);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...authHeaders(), ...(init.headers as Record<string, string> | undefined) },
      credentials: "omit",
    });
  } catch {
    throw new ApiError("No internet connection. Please try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && current) {
    onExpired?.();
    throw new ApiError("Your sign-in has ended. Please sign in again.", 401);
  }
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || "Something went wrong. Please try again.";
    throw new ApiError(String(msg), res.status);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  /** multipart/form-data; React Native sets the boundary itself. */
  form: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }),
};

/** A photo picked on the phone, in the shape React Native's FormData sends as a file. */
export function photoPart(uri: string, mimeType?: string | null, fileName?: string | null) {
  const type = mimeType || "image/jpeg";
  const name = fileName || `photo.${type.split("/")[1] ?? "jpg"}`;
  return { uri, type, name } as unknown as Blob;
}

'use client';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (r) => {
        if (r.ok) return true;
        // Another tab rotated the token a moment ago; the browser already
        // holds the fresh cookies, so retrying the original request works.
        const json = await r.json().catch(() => null);
        return json?.error?.code === 'REFRESH_RACE';
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  retryOn401: boolean = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    typeof options.body === 'string' &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && !url.includes('/api/auth/')) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return apiFetch<T>(url, options, false);
    }
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.error) {
    const errMsg = json?.error?.message || `Request failed (${res.status})`;
    throw new ApiClientError(
      res.status,
      errMsg,
      json?.error?.code,
      json?.error?.details
    );
  }

  return json.data as T;
}

export async function downloadFile(url: string, fallbackFilename: string) {
  let res = await fetch(url, { credentials: 'include' });
  if (res.status === 401) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      res = await fetch(url, { credentials: 'include' });
    }
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new ApiClientError(
      res.status,
      json?.error?.message || 'Download failed'
    );
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function downloadDataUrl(dataUrl: string, filename: string) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

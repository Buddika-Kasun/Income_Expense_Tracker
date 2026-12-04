let tokenProvider: (() => Promise<string | null>) | null = null;
let devTestAccountId: number | null = null;

export function setAuthTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

export function setDevTestAccountId(id: number | null) {
  devTestAccountId = id;
}

export function getDevTestAccountId(): number | null {
  return devTestAccountId;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = tokenProvider ? await tokenProvider() : null;
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (devTestAccountId !== null) {
    headers.set('X-Dev-Test-User-Id', String(devTestAccountId));
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

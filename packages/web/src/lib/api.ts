const API_BASE = '/api';

export async function fetchJSON<T>(endpoint: string): Promise<T> {
  const res = await fetch(`${API_BASE}${endpoint}`);
  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${res.statusText} (${endpoint})`);
  }
  return res.json() as Promise<T>;
}

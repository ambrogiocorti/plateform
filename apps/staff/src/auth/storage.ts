const DEVICE_KEY = "plateform.deviceToken";
const SESSION_KEY = "plateform.session";

export interface StoredSession {
  token: string;
  user: { id: string; name: string; roles: string[] };
  method: "ONLINE" | "PIN" | "DEV";
}

export const deviceToken = {
  get: () => localStorage.getItem(DEVICE_KEY),
  set: (t: string) => localStorage.setItem(DEVICE_KEY, t),
  clear: () => localStorage.removeItem(DEVICE_KEY),
};

export const storedSession = {
  get(): StoredSession | null {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredSession;
    } catch {
      return null;
    }
  },
  set: (s: StoredSession) => localStorage.setItem(SESSION_KEY, JSON.stringify(s)),
  clear: () => localStorage.removeItem(SESSION_KEY),
};

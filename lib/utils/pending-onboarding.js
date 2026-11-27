// Answers a visitor gave before they had an account. They live only in this
// browser (never sent anywhere) until sign-up finishes, then they are submitted
// once and removed. They expire after a day.
export const PENDING_KEY = 'tintkin_pending_onboarding';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function store() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function savePending(payload, now = Date.now(), storage = store()) {
  if (!storage || !payload || typeof payload !== 'object') return false;
  try {
    storage.setItem(PENDING_KEY, JSON.stringify({ at: now, payload }));
    return true;
  } catch {
    return false;
  }
}

/** The saved answers, or null if there are none, they are stale, or they cannot be read. */
export function readPending(now = Date.now(), storage = store()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.at !== 'number' || now - data.at > MAX_AGE_MS || !data.payload || typeof data.payload !== 'object') {
      storage.removeItem(PENDING_KEY);
      return null;
    }
    return data.payload;
  } catch {
    return null;
  }
}

export function clearPending(storage = store()) {
  try {
    storage?.removeItem(PENDING_KEY);
  } catch {
    // nothing to clean up
  }
}

// Journal: one short private note per day, with an optional "how my skin feels" tag.

export const JOURNAL_MAX_CHARS = 500;
export const JOURNAL_LIST_LIMIT = 60;

export const SKIN_FEELINGS = Object.freeze([
  { value: "glowing", label: "Glowing", emoji: "✨" },
  { value: "calm", label: "Calm", emoji: "😌" },
  { value: "dry", label: "Dry or tight", emoji: "🏜️" },
  { value: "oily", label: "Oily", emoji: "💧" },
  { value: "irritated", label: "Irritated", emoji: "🔥" },
  { value: "breakout", label: "Breaking out", emoji: "🌋" },
]);

const FEELING_VALUES = new Set(SKIN_FEELINGS.map((f) => f.value));
/** @param {unknown} v */
export const isFeeling = (v) => typeof v === "string" && FEELING_VALUES.has(v);

/** Strips control characters and trims, so a note is plain text and fits the limit. */
/** @param {unknown} text */
export function cleanNote(text) {
  if (typeof text !== "string") return "";
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n/g, "\n").trim().slice(0, JOURNAL_MAX_CHARS);
}

/**
 * Validates a journal submission. Needs a note or a feeling (or both).
 * @returns {{ ok: true, text: string, feeling: string|null, error?: undefined } | { ok: false, error: string, text?: undefined, feeling?: undefined }}
 */
export function parseEntry(/** @type {{ text?: unknown, feeling?: unknown }} */ { text, feeling } = {}) {
  if (feeling != null && feeling !== "" && !isFeeling(feeling)) return { ok: false, error: "Pick one of the skin feelings." };
  const note = cleanNote(text);
  const tag = typeof feeling === "string" && isFeeling(feeling) ? feeling : null;
  if (!note && !tag) return { ok: false, error: "Write a few words or pick how your skin feels." };
  return { ok: true, text: note, feeling: tag };
}

/** @param {unknown} v */
export const isDayKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

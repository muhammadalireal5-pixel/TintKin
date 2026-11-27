import test from "node:test";
import assert from "node:assert/strict";
import { buildKinSystemPrompt, sanitizeHistory, kinQuotaLeft, clampWords, KIN_MAX_TURNS } from "../lib/plan/kin-chat.js";
import { getTierKinChatLimit } from "../lib/constants/quotas.js";

test("tier chat limits", () => {
  assert.equal(getTierKinChatLimit("free"), 5);
  assert.equal(getTierKinChatLimit("standard"), 30);
  assert.equal(getTierKinChatLimit("premium"), 100);
  assert.equal(getTierKinChatLimit("nope"), 5);
});

test("quota math resets on a new month", () => {
  assert.deepEqual(kinQuotaLeft(5, { monthKey: "2026-11", monthCount: 3 }, "2026-11"), { limit: 5, used: 3, left: 2 });
  assert.equal(kinQuotaLeft(5, { monthKey: "2026-10", monthCount: 5 }, "2026-11").left, 5);
  assert.equal(kinQuotaLeft(5, { monthKey: "2026-11", monthCount: 9 }, "2026-11").left, 0);
  assert.equal(kinQuotaLeft(5, undefined, "2026-11").used, 0);
});

test("history keeps the last turns, drops junk", () => {
  const h = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
  const out = sanitizeHistory([...h, { role: "system", content: "x" }, null, { role: "user", content: 4 }]);
  assert.equal(out.length, KIN_MAX_TURNS);
  assert.equal(out.at(-1).content, "m9");
  assert.deepEqual(sanitizeHistory("nope"), []);
});

test("prompt carries safety gates and guardrails", () => {
  const p = buildKinSystemPrompt({ profile: "dry skin", steps: ["[am] Cleanser"], safety: "Safety rules (must follow): x.", pregnant: true, sensitive: true });
  assert.match(p, /pregnant/);
  assert.match(p, /sensitive skin/);
  assert.match(p, /dermatologist/);
  assert.match(p, /Never diagnose/);
  assert.match(p, /brands/);
  assert.match(p, /120 words/);
  assert.match(p, /Cleanser/);
  assert.doesNotMatch(buildKinSystemPrompt({ profile: "x" }), /pregnant/);
});

test("clampWords bounds replies", () => {
  assert.equal(clampWords("short answer."), "short answer.");
  const long = Array.from({ length: 200 }, () => "word").join(" ");
  assert.ok(clampWords(long, 120).split(/\s+/).length <= 121);
});

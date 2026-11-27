import { test } from "node:test";
import assert from "node:assert/strict";

const { welcomeReducer, initialWelcome, WELCOME } = await import("../app/welcome/welcome-machine.js");
const { commitReducer, initialCommit, COMMIT } = await import("../app/components/commitment-machine.js");

const runW = (s, ...a) => a.reduce(welcomeReducer, s);
const runC = (s, ...a) => a.reduce(commitReducer, s);

// ---------- welcome ----------

test("welcome: selfie choice -> building -> built -> reveal", () => {
  let s = initialWelcome(false);
  assert.equal(s.phase, WELCOME.CHOICE);
  s = runW(s, { type: "skipSelfie" });
  assert.equal(s.phase, WELCOME.BUILDING);
  s = runW(s, { type: "built", plan: { id: "p1" } });
  assert.deepEqual([s.phase, s.plan.id], [WELCOME.BUILT, "p1"]);
  s = runW(s, { type: "animationDone" });
  assert.equal(s.phase, WELCOME.REVEAL);
});

test("welcome: people who already have a scan skip the selfie question", () => {
  assert.equal(initialWelcome(true).phase, WELCOME.BUILDING);
});

test("welcome: a failed build can be retried and then succeed", () => {
  let s = runW(initialWelcome(true), { type: "buildFailed", error: "nope" });
  assert.deepEqual([s.phase, s.error], [WELCOME.FAILED, "nope"]);
  s = runW(s, { type: "retry" });
  assert.deepEqual([s.phase, s.error], [WELCOME.BUILDING, ""]);
  s = runW(s, { type: "built", plan: { id: "p2" } });
  assert.equal(s.phase, WELCOME.BUILT);
});

test("welcome: out-of-phase events are ignored", () => {
  const choice = initialWelcome(false);
  assert.strictEqual(welcomeReducer(choice, { type: "built", plan: {} }), choice, "no plan before building starts");
  assert.strictEqual(welcomeReducer(choice, { type: "animationDone" }), choice);
  const failed = runW(initialWelcome(true), { type: "buildFailed", error: "x" });
  assert.strictEqual(welcomeReducer(failed, { type: "built", plan: {} }), failed, "a stale build cannot overwrite a failure");
  const reveal = runW(initialWelcome(true), { type: "built", plan: {} }, { type: "animationDone" });
  assert.strictEqual(welcomeReducer(reveal, { type: "animationDone" }), reveal);
  assert.strictEqual(welcomeReducer(reveal, { type: "retry" }), reveal);
});

// ---------- commitment ----------

test("commit: hold to the end", () => {
  let s = runC(initialCommit, { type: "press" });
  assert.equal(s.phase, COMMIT.HOLDING);
  s = runC(s, { type: "progress", value: 0.5 });
  assert.equal(s.progress, 0.5);
  s = runC(s, { type: "commit", fx: { x: 10, y: 20 } });
  assert.deepEqual([s.phase, s.progress, s.fx], [COMMIT.COMMITTED, 1, { x: 10, y: 20 }]);
});

test("commit: releasing early springs back to idle at zero", () => {
  const s = runC(initialCommit, { type: "press" }, { type: "progress", value: 0.7 }, { type: "release" });
  assert.deepEqual([s.phase, s.progress], [COMMIT.IDLE, 0]);
});

test("commit: the tap link commits straight from idle", () => {
  assert.equal(runC(initialCommit, { type: "commit", fx: null }).phase, COMMIT.COMMITTED);
});

test("commit: once committed, release, press and a second commit change nothing", () => {
  const done = runC(initialCommit, { type: "commit", fx: { x: 1, y: 2 } });
  for (const a of [{ type: "release" }, { type: "press" }, { type: "progress", value: 0.1 }, { type: "commit", fx: { x: 9, y: 9 } }]) {
    assert.strictEqual(commitReducer(done, a), done, a.type);
  }
});

test("commit: a save error returns to idle so the user can try again", () => {
  const done = runC(initialCommit, { type: "commit", fx: { x: 1, y: 2 } });
  const back = commitReducer(done, { type: "failed" });
  assert.deepEqual(back, initialCommit);
  assert.equal(runC(back, { type: "press" }).phase, COMMIT.HOLDING, "and they can hold again");
});

test("commit: progress outside the holding phase or range is ignored or clamped", () => {
  assert.strictEqual(commitReducer(initialCommit, { type: "progress", value: 0.5 }), initialCommit);
  const holding = runC(initialCommit, { type: "press" });
  assert.equal(commitReducer(holding, { type: "progress", value: 7 }).progress, 1);
  assert.equal(commitReducer(holding, { type: "progress", value: -1 }).progress, 0);
  assert.strictEqual(commitReducer(initialCommit, { type: "failed" }), initialCommit, "failed only applies once committed");
});

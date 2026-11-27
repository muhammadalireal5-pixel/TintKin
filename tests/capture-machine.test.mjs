import { test } from "node:test";
import assert from "node:assert/strict";

const { captureReducer, initialState, PHASE, isBusy, scanStageOf } = await import("../app/capture/capture-machine.js");

const run = (state, ...actions) => actions.reduce(captureReducer, state);
const photo = { type: "pick", url: "blob:raw", file: "RAW" };
const cropped = { type: "cropDone", url: "blob:crop", file: "CROP" };
const ready = () => run(initialState, photo, cropped);

test("happy path: idle -> cropping -> preview -> checking -> uploading -> analyzing -> done", () => {
  let s = initialState;
  const seen = [s.phase];
  for (const a of [photo, cropped, { type: "analyze" }, { type: "uploadStart" }, { type: "uploaded" }, { type: "succeeded", message: "Done!" }]) {
    s = captureReducer(s, a);
    seen.push(s.phase);
  }
  assert.deepEqual(seen, ["idle", "cropping", "preview", "checking", "uploading", "analyzing", "done"]);
  assert.equal(s.doneMessage, "Done!");
  assert.equal(s.file, "CROP");
});

test("a double tap on Analyze cannot start a second upload", () => {
  const once = run(ready(), { type: "analyze" });
  assert.equal(once.phase, PHASE.CHECKING);
  assert.strictEqual(captureReducer(once, { type: "analyze" }), once, "second Analyze is ignored while checking");
  const uploading = run(once, { type: "uploadStart" });
  assert.strictEqual(captureReducer(uploading, { type: "analyze" }), uploading, "and while uploading");
  assert.strictEqual(captureReducer(uploading, { type: "uploadStart" }), uploading);
});

test("quality rejection returns to the preview with the message", () => {
  const s = run(ready(), { type: "analyze" }, { type: "rejected", message: "Too dark." });
  assert.equal(s.phase, PHASE.PREVIEW);
  assert.equal(s.error, "Too dark.");
  assert.equal(s.file, "CROP", "the photo is kept so they can retry or retake");
});

test("upload or analysis failure returns to the preview and keeps the photo", () => {
  for (const mid of [["uploadStart"], ["uploadStart", "uploaded"]]) {
    const s = run(ready(), { type: "analyze" }, ...mid.map((type) => ({ type })), { type: "failed", message: "Upload failed." });
    assert.equal(s.phase, PHASE.PREVIEW);
    assert.equal(s.error, "Upload failed.");
    assert.equal(s.preview, "blob:crop");
  }
});

test("analyzing again after a failure works, and clears the old error", () => {
  const failed = run(ready(), { type: "analyze" }, { type: "uploadStart" }, { type: "failed", message: "x" });
  const again = captureReducer(failed, { type: "analyze" });
  assert.equal(again.phase, PHASE.CHECKING);
  assert.equal(again.error, "");
});

test("crop cancel: back to the existing photo, or out if there was none", () => {
  const fresh = run(initialState, photo, { type: "cropCancel" });
  assert.equal(fresh.phase, PHASE.IDLE);
  assert.equal(fresh.rawImage, null);
  assert.equal(fresh.preview, null);

  const recrop = run(ready(), { type: "recrop" });
  assert.equal(recrop.phase, PHASE.CROPPING);
  const back = captureReducer(recrop, { type: "cropCancel" });
  assert.equal(back.phase, PHASE.PREVIEW);
  assert.equal(back.preview, "blob:crop");
});

test("picking a new photo from the preview re-enters cropping and resets the flip", () => {
  const flipped = run(ready(), { type: "flip" });
  assert.equal(flipped.flipped, true);
  const s = captureReducer(flipped, { type: "pick", url: "blob:raw2", file: "RAW2" });
  assert.equal(s.phase, PHASE.CROPPING);
  assert.equal(s.flipped, false);
  assert.equal(s.rawImage, "blob:raw2");
});

test("reset clears everything, including a stale error", () => {
  const s = run(ready(), { type: "analyze" }, { type: "rejected", message: "Blurry." }, { type: "reset" });
  assert.deepEqual(s, initialState);
});

test("nothing can interrupt a scan in flight", () => {
  const uploading = run(ready(), { type: "analyze" }, { type: "uploadStart" });
  for (const a of [photo, { type: "reset" }, { type: "recrop" }, { type: "flip" }, { type: "cropDone", url: "u", file: "f" }, { type: "cropCancel" }]) {
    assert.strictEqual(captureReducer(uploading, a), uploading, a.type);
  }
  const done = run(uploading, { type: "uploaded" }, { type: "succeeded", message: "ok" });
  assert.strictEqual(captureReducer(done, { type: "reset" }), done);
  assert.strictEqual(captureReducer(done, { type: "failed", message: "late" }), done);
});

test("out-of-order events are ignored", () => {
  assert.strictEqual(captureReducer(initialState, { type: "uploaded" }), initialState);
  assert.strictEqual(captureReducer(initialState, { type: "succeeded", message: "x" }), initialState);
  assert.strictEqual(captureReducer(initialState, { type: "analyze" }), initialState, "no photo, nothing to analyse");
  assert.strictEqual(captureReducer(initialState, { type: "recrop" }), initialState);
});

test("busy and stage helpers", () => {
  assert.equal(isBusy(PHASE.CHECKING), false);
  assert.equal(isBusy(PHASE.UPLOADING), true);
  assert.equal(isBusy(PHASE.DONE), true);
  assert.deepEqual([PHASE.IDLE, PHASE.UPLOADING, PHASE.ANALYZING, PHASE.DONE].map(scanStageOf), [null, "upload", "analyze", "done"]);
});

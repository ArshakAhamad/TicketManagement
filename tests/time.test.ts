import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStatusDurations } from "../src/lib/time";
import { dueStateFor, escapeLike, fmtClock, fmtDuration, fmtHours, initials, todayInTz } from "../src/lib/format";

const at = (iso: string) => new Date(iso);

test("time in each status adds up and the last status runs until now", () => {
  const { durations, openSeconds } = computeStatusDurations(
    [
      { toStatus: "Open", changedAt: at("2026-10-20T08:00:00Z") },
      { toStatus: "In progress", changedAt: at("2026-10-21T08:00:00Z") },
    ],
    at("2026-10-23T08:00:00Z"),
  );
  assert.deepEqual(durations, [
    { status: "Open", seconds: 86400 },
    { status: "In progress", seconds: 172800 },
  ]);
  assert.equal(openSeconds, 259200);
});

test("a closed ticket stops counting once it is Done", () => {
  const { durations, openSeconds } = computeStatusDurations(
    [
      { toStatus: "Open", changedAt: at("2026-10-20T08:00:00Z") },
      { toStatus: "In progress", changedAt: at("2026-10-20T10:00:00Z") },
      { toStatus: "Done", changedAt: at("2026-10-20T12:00:00Z") },
    ],
    at("2026-11-30T00:00:00Z"),
  );
  assert.deepEqual(durations, [
    { status: "Open", seconds: 7200 },
    { status: "In progress", seconds: 7200 },
  ]);
  assert.equal(openSeconds, 14400);
});

test("reopening a ticket adds to the same status and skips the time spent in Done", () => {
  const { durations, openSeconds } = computeStatusDurations(
    [
      { toStatus: "Open", changedAt: at("2026-10-20T08:00:00Z") },
      { toStatus: "Done", changedAt: at("2026-10-20T09:00:00Z") },
      { toStatus: "Open", changedAt: at("2026-10-22T09:00:00Z") },
      { toStatus: "Waiting", changedAt: at("2026-10-22T10:00:00Z") },
    ],
    at("2026-10-22T12:00:00Z"),
  );
  assert.deepEqual(durations, [
    { status: "Open", seconds: 7200 },
    { status: "Waiting", seconds: 7200 },
  ]);
  assert.equal(openSeconds, 14400);
});

test("history given out of order is sorted first and an empty history gives zero", () => {
  const sorted = computeStatusDurations(
    [
      { toStatus: "In progress", changedAt: at("2026-10-20T10:00:00Z") },
      { toStatus: "Open", changedAt: at("2026-10-20T08:00:00Z") },
    ],
    at("2026-10-20T11:00:00Z"),
  );
  assert.deepEqual(sorted.durations, [
    { status: "Open", seconds: 7200 },
    { status: "In progress", seconds: 3600 },
  ]);
  assert.deepEqual(computeStatusDurations([], new Date()), { durations: [], openSeconds: 0 });
});

test("duration formatting", () => {
  assert.equal(fmtDuration(0), "0m");
  assert.equal(fmtDuration(30), "<1m");
  assert.equal(fmtDuration(45 * 60), "45m");
  assert.equal(fmtDuration(5 * 3600 + 30 * 60), "5h 30m");
  assert.equal(fmtDuration(3 * 86400 + 4 * 3600), "3d 4h");
  assert.equal(fmtHours(19800), "5h 30m");
  assert.equal(fmtHours(5 * 86400), "120h 0m");
  assert.equal(fmtClock(19812), "05:30:12");
});

test("due state", () => {
  assert.equal(dueStateFor("2026-10-24", "Waiting", "2026-10-26"), "overdue");
  assert.equal(dueStateFor("2026-10-26", "Open", "2026-10-26"), "today");
  assert.equal(dueStateFor("2026-10-28", "Open", "2026-10-26"), "ok");
  assert.equal(dueStateFor("2026-10-24", "Done", "2026-10-26"), "done");
  assert.equal(dueStateFor(null, "Open", "2026-10-26"), "none");
});

test("helpers", () => {
  assert.equal(initials("Sara Mohammed"), "SM");
  assert.equal(initials("Omar"), "OM");
  assert.equal(escapeLike("50%_[x]\\"), "50\\%\\_\\[x]\\\\");
  assert.match(todayInTz("Asia/Dubai"), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(todayInTz("Asia/Dubai", new Date("2026-10-26T21:00:00Z")), "2026-10-27");
});

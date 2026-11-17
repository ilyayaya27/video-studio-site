import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarDate,
  demoSlots,
  moscowToday,
  nextMonday,
  weekDays,
} from "./booking";

describe("studio demonstration calendar", () => {
  test("uses the Moscow calendar day across a UTC midnight boundary", () => {
    assert.equal(moscowToday(new Date("2026-11-17T21:30:00Z")), "2026-11-18");
  });

  test("next Monday advances over month/year boundaries and does not book the current Monday", () => {
    assert.equal(nextMonday("2026-11-23"), "2026-11-30");
    assert.equal(nextMonday("2026-12-31"), "2027-01-04");
    assert.deepEqual(weekDays("2026-12-28", 0), [
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });

  test("rejects invalid dates and navigation outside the available weeks", () => {
    assert.throws(() => calendarDate("2026-02-30"), RangeError);
    assert.throws(() => weekDays("2026-11-23", -1), RangeError);
    assert.throws(() => weekDays("2026-11-23", 8), RangeError);
  });
});

describe("duration-aware demonstration availability", () => {
  test("allows adjacent sessions but blocks any overlap with existing occupancy", () => {
    const twoHours = demoSlots("2026-11-23", 2);
    assert.equal(twoHours.find((slot) => slot.hour === 10)?.available, true);
    assert.equal(twoHours.find((slot) => slot.hour === 12)?.available, false);
    assert.equal(twoHours.find((slot) => slot.hour === 14)?.available, true);
    assert.equal(
      demoSlots("2026-11-23", 3).find((slot) => slot.hour === 10)?.available,
      false,
    );
  });

  test("does not allow a session to extend beyond closing time", () => {
    assert.equal(
      demoSlots("2026-11-24", 2).find((slot) => slot.hour === 18)?.available,
      true,
    );
    assert.equal(
      demoSlots("2026-11-24", 3).find((slot) => slot.hour === 18)?.available,
      false,
    );
  });
});

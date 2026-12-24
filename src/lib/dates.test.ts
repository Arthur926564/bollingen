import { describe, expect, it } from "vitest";
import { addDays, isoWeekday, longDate, monthShort, shortDate, weekdayShort } from "./dates";

describe("calendar days", () => {
  it("names a date without time zone drift", () => {
    expect(shortDate("2026-12-01")).toBe("Tue 1 Dec");
    expect(longDate("2026-12-01")).toBe("Tuesday 1 December");
    expect(longDate("2026-12-13")).toBe("Sunday 13 December");
    expect(weekdayShort("2026-12-13")).toBe("Sun");
    expect(monthShort(5)).toBe("May");
  });

  it("knows the ISO weekday", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
  });

  it("moves by days across a year and a leap day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
});

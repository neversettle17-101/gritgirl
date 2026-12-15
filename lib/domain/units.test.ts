import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatDistance,
  formatMinutes,
  formatPace,
  formatPaceFromSecPerKm,
  formatPaceValue,
  formatSetTime,
  formatWeight,
  fromKg,
  fromMetres,
  fromPaceSecPerKm,
  joinClock,
  paceSecondsPer,
  parseDecimal,
  parseDuration,
  parsePaceSeconds,
  splitClock,
  toKg,
  toMetres,
  toPaceSecPerKm,
} from "./units";

describe("distance", () => {
  it("stores whole metres", () => {
    expect(toMetres(5.2, "km")).toBe(5200);
    expect(toMetres(3.1, "mi")).toBe(4989);
    expect(toMetres(1, "mi")).toBe(1609);
  });
  it("displays in the user's unit with 2 decimals", () => {
    expect(formatDistance(5200, "km")).toBe("5.20");
    expect(formatDistance(1609, "mi")).toBe("1.00");
    expect(fromMetres(10000, "km")).toBe(10);
  });
});

describe("weight", () => {
  it("keeps kg as typed (2 decimals)", () => {
    expect(toKg(42.5, "kg")).toBe(42.5);
    expect(toKg(42.123, "kg")).toBe(42.12);
  });
  it("converts lb to kg and back without drift", () => {
    expect(toKg(45, "lb")).toBe(20.41);
    expect(fromKg(toKg(45, "lb"), "lb")).toBe(45);
    for (const lb of [2.5, 10, 95, 135, 225, 315.5]) {
      expect(fromKg(toKg(lb, "lb"), "lb")).toBe(lb);
    }
  });
  it("formats bodyweight as BW", () => {
    expect(formatWeight(null, "kg")).toBe("BW");
    expect(formatWeight(40, "kg")).toBe("40");
    expect(formatWeight(20.41, "lb")).toBe("45");
  });
});

describe("pace", () => {
  it("is duration / distance in km", () => {
    // 31:04 for 5.2 km → 358.46 s/km → 5:58 /km
    expect(paceSecondsPer(1864, 5200, "km")).toBeCloseTo(358.46, 1);
    expect(formatPace(1864, 5200, "km")).toBe("5:58 /km");
    expect(formatPace(1860, 5000, "km")).toBe("6:12 /km");
  });
  it("supports miles", () => {
    expect(formatPace(600, 1609, "mi")).toBe("10:00 /mi");
  });
  it("is unknown without distance or duration", () => {
    expect(paceSecondsPer(1800, null, "km")).toBeNull();
    expect(paceSecondsPer(null, 5000, "km")).toBeNull();
    expect(formatPace(1800, 0, "km")).toBe("—");
  });
  it("never shows :60 seconds", () => {
    // 359.6 s/km rounds to 360 → 6:00
    expect(formatPace(1798, 5000, "km")).toBe("6:00 /km");
  });
});

describe("parseDuration", () => {
  it("reads clock formats", () => {
    expect(parseDuration("31:04")).toBe(1864);
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(parseDuration("0:45", "seconds")).toBe(45);
  });
  it("treats bare numbers as minutes or seconds", () => {
    expect(parseDuration("43")).toBe(2580);
    expect(parseDuration("60", "seconds")).toBe(60);
    expect(parseDuration("1.5")).toBe(90);
  });
  it("reads unit suffixes", () => {
    expect(parseDuration("43 min")).toBe(2580);
    expect(parseDuration("43 MIN")).toBe(2580);
    expect(parseDuration("1h 5m")).toBe(3900);
    expect(parseDuration("90s", "minutes")).toBe(90);
    expect(parseDuration("2m 30s")).toBe(150);
  });
  it("rejects junk, zero and out-of-range clock parts", () => {
    for (const s of ["", "  ", "abc", "12:61", "1:60:00", "0", "0:00", "5 apples", "-3", ":", ":00", ":75"]) {
      expect(parseDuration(s), s).toBeNull();
    }
  });
  it("reads seconds-only entries from the MIN/SEC fields", () => {
    expect(parseDuration(":30")).toBe(30);
    expect(parseDuration("31:4")).toBe(1864);
  });
});

describe("MIN / SEC fields (splitClock / joinClock)", () => {
  it("splits clock values into minutes and seconds", () => {
    expect(splitClock("31:04")).toEqual({ min: "31", sec: "04" });
    expect(splitClock("43")).toEqual({ min: "43", sec: "" });
    expect(splitClock(":30")).toEqual({ min: "", sec: "30" });
    expect(splitClock("")).toEqual({ min: "", sec: "" });
  });
  it("folds hours into minutes so existing long runs stay editable", () => {
    // Edit mode pre-fills stored seconds via formatClock, which uses h:mm:ss over an hour.
    expect(splitClock(formatClock(5220))).toEqual({ min: "87", sec: "00" });
    expect(splitClock("1:02:03")).toEqual({ min: "62", sec: "03" });
  });
  it("keeps unrecognised text in the minutes field", () => {
    expect(splitClock("1h 5m")).toEqual({ min: "1h 5m", sec: "" });
  });
  it("joins fields into a value parseDuration reads", () => {
    expect(joinClock("31", "04")).toBe("31:04");
    expect(joinClock("43", "")).toBe("43");
    expect(joinClock("", "30")).toBe(":30");
    expect(joinClock("", "")).toBe("");
    expect(parseDuration(joinClock("31", "04"))).toBe(1864);
    expect(parseDuration(joinClock("43", ""))).toBe(2580);
    expect(parseDuration(joinClock("", "45"))).toBe(45);
    expect(parseDuration(joinClock("87", "00"))).toBe(5220);
    expect(parseDuration(joinClock("31", "60"))).toBeNull();
  });
  it("round-trips every stored duration through the fields", () => {
    for (const sec of [1, 45, 60, 1864, 3599, 3600, 3723, 5220, 36000]) {
      const { min, sec: s } = splitClock(formatClock(sec));
      expect(parseDuration(joinClock(min, s)), String(sec)).toBe(sec);
    }
  });
  it("works for pace too", () => {
    expect(parsePaceSeconds(joinClock("5", "30"))).toBe(330);
    expect(parsePaceSeconds(joinClock("", "50"))).toBe(50);
    expect(parsePaceSeconds(joinClock("5", ""))).toBe(300);
  });
});

describe("formatting", () => {
  it("formats clock times", () => {
    expect(formatClock(1864)).toBe("31:04");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(formatClock(59)).toBe("0:59");
  });
  it("formats receipt minutes", () => {
    expect(formatMinutes(1864)).toBe("31 MIN");
    expect(formatMinutes(3900)).toBe("1 H 05 MIN");
    expect(formatMinutes(null)).toBe("—");
  });
  it("formats set times", () => {
    expect(formatSetTime(45)).toBe("45s");
    expect(formatSetTime(90)).toBe("1:30");
  });
  it("parses decimals with comma or dot", () => {
    expect(parseDecimal("5,2")).toBe(5.2);
    expect(parseDecimal("5.25")).toBe(5.25);
    expect(parseDecimal(".5")).toBe(0.5);
    expect(parseDecimal("5.")).toBe(5);
    expect(parseDecimal("5.2.1")).toBeNull();
    expect(parseDecimal("-1")).toBeNull();
    expect(parseDecimal("")).toBeNull();
  });
});

describe("pace parsing and SI conversion", () => {
  it("parses typed paces with or without unit suffixes", () => {
    expect(parsePaceSeconds("5:00")).toBe(300);
    expect(parsePaceSeconds("4:45 /km")).toBe(285);
    expect(parsePaceSeconds("8:05/mi")).toBe(485);
    expect(parsePaceSeconds("5")).toBe(300);
    expect(parsePaceSeconds("")).toBeNull();
    expect(parsePaceSeconds("5:60")).toBeNull();
    expect(parsePaceSeconds("0:00")).toBeNull();
  });

  it("converts pace between /km and /mi via SI sec/km", () => {
    expect(toPaceSecPerKm(300, "km")).toBe(300);
    expect(toPaceSecPerKm(483, "mi")).toBe(300);
    expect(formatPaceValue(fromPaceSecPerKm(300, "mi"))).toBe("8:03");
    expect(formatPaceFromSecPerKm(300, "km")).toBe("5:00 /km");
    expect(formatPaceFromSecPerKm(300, "mi")).toBe("8:03 /mi");
    expect(formatPaceFromSecPerKm(null, "km")).toBe("—");
  });
});

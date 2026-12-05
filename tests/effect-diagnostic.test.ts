import { describe, expect, it } from "vitest";
import { missingServicesFromEffectChannels } from "../src/compiler/effect-diagnostic.js";

describe("missingServicesFromEffectChannels", () => {
  it("returns services present in the actual channel but absent from expected", () => {
    expect(missingServicesFromEffectChannels("Clock2", "Never")).toEqual([
      "Clock2",
    ]);
    expect(
      missingServicesFromEffectChannels("Clock2 | Database", "Database"),
    ).toEqual(["Clock2"]);
  });

  it("ignores never, unknown, and any in both channels", () => {
    expect(
      missingServicesFromEffectChannels("Clock2 | never", "unknown"),
    ).toEqual(["Clock2"]);
    expect(missingServicesFromEffectChannels("any | Clock2", "any")).toEqual([
      "Clock2",
    ]);
    expect(missingServicesFromEffectChannels("never", "Clock2")).toEqual([]);
  });
});

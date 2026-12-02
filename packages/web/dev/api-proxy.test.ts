import { describe, expect, it } from "vitest";
import { apiRequestVerdict } from "./api-proxy.ts";

describe("apiRequestVerdict", () => {
  it("forwards requests from the app's own pages", () => {
    expect(apiRequestVerdict("same-origin")).toBe("Forward");
  });

  it.each(["same-site", "cross-site", "none"])("rejects Sec-Fetch-Site %s", (site) => {
    expect(apiRequestVerdict(site)).toBe("Reject");
  });

  it("rejects requests that carry no Sec-Fetch-Site", () => {
    expect(apiRequestVerdict(undefined)).toBe("Reject");
  });

  it("rejects a repeated header", () => {
    expect(apiRequestVerdict(["same-origin", "same-origin"])).toBe("Reject");
  });
});

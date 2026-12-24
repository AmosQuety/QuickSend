import { describe, expect, it, vi } from "vitest";

vi.mock("../src/db/repositories", async () => await import("./fakeDb"));

import { summarise } from "../src/routes/admin";

describe("summarise", () => {
  it("builds totals, rates and an empty-filled daily series", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const result = summarise(
      [
        { status: "sent", channel: "email", created_at: "2026-12-23T08:00:00Z" },
        { status: "failed", channel: "sms", created_at: "2026-12-21T08:00:00Z" },
        { status: "queued", channel: "email", created_at: "2026-12-23T09:00:00Z" }
      ],
      3,
      now
    );
    expect(result.total).toBe(3);
    expect(result.by_channel).toEqual({ email: 2, sms: 1 });
    expect(result.delivery_rate).toBe(50);
    expect(result.daily.map((d) => d.date)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(result.daily[0]).toMatchObject({ total: 1, failed: 1 });
    expect(result.daily[2]).toMatchObject({ total: 2, sent: 1 });
  });

  it("has no rate before anything finishes", () => {
    expect(summarise([], 1).delivery_rate).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { API_URL, downloadUrl, eventUrl } from "./api.js";

describe("api helpers", () => {
  it("builds download and event URLs from the configured base", () => {
    expect(downloadUrl("abc 123")).toBe(`${API_URL}/api/files/abc%20123`);
    expect(eventUrl("job-1")).toBe(`${API_URL}/api/jobs/job-1/events`);
  });
});

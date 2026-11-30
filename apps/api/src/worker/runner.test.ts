import { describe, expect, it } from "vitest";
import { createLineSink } from "./runner.js";

describe("createLineSink", () => {
  it("splits lines across chunk boundaries", () => {
    const lines: string[] = [];
    const sink = createLineSink((line) => lines.push(line));
    sink.feed(Buffer.from("first\nsec"));
    sink.feed(Buffer.from("ond\nthird"));
    sink.flush();
    expect(lines).toEqual(["first", "second", "third"]);
  });

  it("handles CRLF and empty trailing chunks", () => {
    const lines: string[] = [];
    const sink = createLineSink((line) => lines.push(line));
    sink.feed(Buffer.from("a\r\nb\r\n"));
    sink.flush();
    expect(lines).toEqual(["a", "b"]);
  });
});

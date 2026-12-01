import { expect, test } from "@playwright/test";

test("demo mode shows the full flow from URL to ready file", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Offline");

  await page.getByRole("button", { name: "Demo mode" }).click();
  await page.getByLabel("YouTube video or playlist link").fill("https://www.youtube.com/playlist?list=PL1234567890");
  await page.getByRole("button", { name: "Analyze link" }).click();

  await expect(page.getByText("Playlist found")).toBeVisible();
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("button", { name: /Start download/ }).click();

  await expect(page.getByLabel("Live processing log")).toBeVisible();
  await expect(page.getByText("worker", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ready to download" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Demo mode: this is a simulated result", { exact: false })).toBeVisible();
});

test("restores an active job and its log after a refresh", async ({ page }) => {
  const probeResult = {
    kind: "video",
    id: "dQw4w9WgXcQ",
    title: "Test video",
    entries: [
      {
        index: 1,
        id: "dQw4w9WgXcQ",
        title: "Test video",
        duration: 20,
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        thumbnail: null,
      },
    ],
    sourceUrl: "https://youtu.be/dQw4w9WgXcQ",
    webpageUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  };
  const job = {
    id: "job-1",
    state: "running",
    createdAt: "2026-12-01T05:00:00.000Z",
    updatedAt: "2026-12-01T05:00:01.000Z",
    request: {
      sourceUrl: "https://youtu.be/dQw4w9WgXcQ",
      entryIds: null,
      format: "mp3",
      quality: "192k",
    },
    result: null,
    error: null,
    progress: 0,
  };
  const event = {
    type: "worker.note",
    level: "info",
    message: "Worker picked up the job",
    ts: "2026-12-01T05:00:01.000Z",
    jobId: "job-1",
  };

  await page.route("**/api/probe", (route) => route.fulfill({ json: { ok: true, result: probeResult } }));
  await page.route("**/api/jobs", (route) => route.fulfill({ json: { ok: true, id: "job-1" } }));
  await page.route("**/api/jobs/job-1", (route) => route.fulfill({ json: { ok: true, job } }));
  await page.route("**/api/jobs/job-1/events", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: `event: message\ndata: ${JSON.stringify(event)}\n\n`,
    }),
  );

  await page.goto("/");
  await page.getByLabel("YouTube video or playlist link").fill("https://youtu.be/dQw4w9WgXcQ");
  await page.getByRole("button", { name: "Analyze link" }).click();
  await page.getByText("Video found").waitFor();
  await page.getByRole("button", { name: /Start download/ }).click();

  await expect.poll(() => page.evaluate(() => localStorage.getItem("tuneporter:session:v1"))).toContain("job-1");
  await page.reload();

  await expect(page.getByLabel("Live processing log")).toBeVisible();
  await expect(page.getByText("Worker picked up the job")).toBeVisible();
});

test("rejects an empty link", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Analyze link" })).toBeDisabled();
});

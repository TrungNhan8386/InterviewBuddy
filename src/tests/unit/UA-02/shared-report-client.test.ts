// UA-02 Report, PDF & Share – lib/shared-report: the read-only page of a share link (UC-16).
// fetch is faked. Token boundaries (16 and 128 characters), revoked / unknown links, service errors,
// and ids the mentor must not get.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSampleReport } from "../support/report-fixture.mjs";
import { SHARED_REPORT_DEMOS, SharedReportError, isShareToken, loadSharedReport } from "@/lib/shared-report/client";
import { SHARED_TEXT } from "@/lib/shared-report/text";

const TOKEN = "dt4gDDbO9fK0OsY9lPKoHF9S6gJaG7B7NBklN8TDkSw";
let fetchMock: ReturnType<typeof vi.fn>;
const reply = (response: Response | Error) => {
  fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("isShareToken", () => {
  it.each([
    ["15 characters", "a".repeat(15), false],
    ["16 characters", "a".repeat(16), true],
    ["128 characters", "a".repeat(128), true],
    ["129 characters", "a".repeat(129), false],
    ["base64url alphabet", "Az09-_Az09-_Az09", true],
    ["a slash", `${"a".repeat(16)}/`, false],
    ["a space", `${"a".repeat(16)} `, false],
    ["Vietnamese letters", "ặ".repeat(20), false],
  ])("%s → %s", (_, token, ok) => {
    expect(isShareToken(token)).toBe(ok);
  });
});

describe("loadSharedReport", () => {
  it("opens the link without cookies or referrer and removes answer and question ids", async () => {
    const report = await buildSampleReport();
    reply(Response.json({ report, sharedAt: "2026-12-01T03:20:00Z" }));
    const out = await loadSharedReport(TOKEN);
    expect(fetchMock).toHaveBeenCalledWith(`/api/share/${TOKEN}`, expect.objectContaining({ credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" }));
    expect(out.sample).toBe(false);
    expect(out.sharedAt).toBe("2026-12-01T03:20:00Z");
    expect(out.report.timeline.every((t) => t.answerId === null && t.questionId === null)).toBe(true);
  });

  it("sharedAt that is not text becomes null", async () => {
    reply(Response.json({ report: await buildSampleReport(), sharedAt: 123 }));
    expect((await loadSharedReport(TOKEN)).sharedAt).toBeNull();
  });

  it("a malformed token is 'not available' without any request", async () => {
    reply(Response.json({}));
    await expect(loadSharedReport("short")).rejects.toMatchObject({ code: "LINK_NOT_AVAILABLE" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["404 LINK_NOT_AVAILABLE (revoked or unknown, AF1)", Response.json({ error: { code: "LINK_NOT_AVAILABLE" } }, { status: 404 }), "LINK_NOT_AVAILABLE"],
    ["410 Gone", new Response(null, { status: 410 }), "LINK_NOT_AVAILABLE"],
    ["HTML 404 (API not deployed, AF2)", new Response("<html/>", { status: 404, headers: { "content-type": "text/html" } }), "SERVICE_UNAVAILABLE"],
    ["500", Response.json({ error: { code: "SERVER_ERROR" } }, { status: 500 }), "SERVICE_UNAVAILABLE"],
    ["200 with an invalid report", Response.json({ report: { foo: 1 } }), "SERVICE_UNAVAILABLE"],
    ["200 with a broken JSON body", new Response("{x", { headers: { "content-type": "application/json" } }), "SERVICE_UNAVAILABLE"],
  ])("%s → %s", async (_, response, code) => {
    reply(response);
    await expect(loadSharedReport(TOKEN)).rejects.toMatchObject({ code });
  });

  it("network failure → SERVICE_UNAVAILABLE; leaving the page (abort) is passed through", async () => {
    reply(new TypeError("fetch failed"));
    await expect(loadSharedReport(TOKEN)).rejects.toBeInstanceOf(SharedReportError);
    reply(new DOMException("Aborted", "AbortError"));
    await expect(loadSharedReport(TOKEN)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("demo pages: ready (sample), unavailable and error, after the loading delay", async () => {
    vi.useFakeTimers();
    expect(SHARED_REPORT_DEMOS).toEqual(["ready", "unavailable", "error", "loading"]);
    const ready = loadSharedReport("x", { demo: "ready" });
    const unavailable = loadSharedReport("x", { demo: "unavailable" }).catch((e) => e);
    const error = loadSharedReport("x", { demo: "error" }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(400);
    expect((await ready).sample).toBe(true);
    expect((await unavailable).code).toBe("LINK_NOT_AVAILABLE");
    expect((await error).code).toBe("SERVICE_UNAVAILABLE");
  });
});

it("shared page texts exist in both languages with the same keys", () => {
  expect(Object.keys(SHARED_TEXT.en).sort()).toEqual(Object.keys(SHARED_TEXT.vi).sort());
  expect(SHARED_TEXT.vi.sharedAt("01/12/2026")).toBe("Chia sẻ lúc 01/12/2026");
  expect(SHARED_TEXT.en.sharedAt("01/12/2026")).toBe("Shared on 01/12/2026");
});

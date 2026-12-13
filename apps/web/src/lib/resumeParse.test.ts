import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: { get: mocks.get } }));
import { RESUME_PARSE_MESSAGES, resumeParseMessage, waitForResumeParse } from "./resumeParse";

const profile = (resume_parse_status: string | null) => ({ data: { id: "p1", resume_parse_status } });
const noSleep = () => Promise.resolve();

describe("waitForResumeParse (A-07)", () => {
  beforeEach(() => mocks.get.mockReset());

  it("polls the profile until the worker has finished", async () => {
    mocks.get
      .mockResolvedValueOnce(profile("processing"))
      .mockResolvedValueOnce(profile("processing"))
      .mockResolvedValueOnce(profile("parsed"));
    const result = await waitForResumeParse({ sleep: noSleep });
    expect(result.status).toBe("parsed");
    expect(mocks.get).toHaveBeenCalledTimes(3);
    expect(mocks.get).toHaveBeenCalledWith("/engineers/me");
  });

  it("stops waiting after the time limit and reports it is still processing", async () => {
    mocks.get.mockResolvedValue(profile("processing"));
    const result = await waitForResumeParse({ intervalMs: 1000, timeoutMs: 3000, sleep: noSleep });
    expect(result.status).toBe("processing");
    expect(mocks.get).toHaveBeenCalledTimes(4);
  });

  it("keeps polling across omitted and null statuses until an explicit result", async () => {
    mocks.get
      .mockResolvedValueOnce({ data: { id: "p1" } })
      .mockResolvedValueOnce(profile(null))
      .mockResolvedValueOnce(profile("failed"));
    const result = await waitForResumeParse({ sleep: noSleep });
    expect(result).toEqual({ status: "failed", profile: profile("failed").data });
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });

  it("returns the latest profile as processing if status stays missing", async () => {
    mocks.get.mockResolvedValueOnce(profile(null)).mockResolvedValue({ data: { id: "p1" } });
    const result = await waitForResumeParse({ intervalMs: 1000, timeoutMs: 1000, sleep: noSleep });
    expect(result).toEqual({ status: "processing", profile: { id: "p1" } });
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("has a message for every status and a fallback for unknown ones", () => {
    for (const status of Object.keys(RESUME_PARSE_MESSAGES)) expect(resumeParseMessage(status)).toBeTruthy();
    expect(resumeParseMessage("something-new", "Resume uploaded.")).toBe("Resume uploaded.");
  });
});

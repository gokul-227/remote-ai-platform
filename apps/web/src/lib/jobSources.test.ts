import { describe, expect, it } from "vitest";
import { linkRel, permitsGoogleJobs, originalJobUrl, jobSourceName } from "./jobSources";

describe("job distribution policies", () => {
  it("excludes sources that prohibit Google Jobs redistribution", () => {
    for (const source of ["REMOTIVE", "remotive", "HIMALAYAS", "REMOTE_RSS"]) expect(permitsGoogleJobs(source)).toBe(false);
    expect(permitsGoogleJobs("DIRECT")).toBe(true);
  });
  it("links visibly to the named source without unsafe URLs", () => {
    expect(jobSourceName("REMOTEOK")).toBe("Remote OK");
    expect(jobSourceName("REMOTE_RSS")).toBe("Remote RSS");
    expect(jobSourceName("GREENHOUSE")).toBe("Greenhouse");
    expect(originalJobUrl("https://remotive.com/jobs/example")).toBe("https://remotive.com/jobs/example");
    for (const bad of ["javascript:alert(1)", "//example.com", "https://user:secret@example.com", "data:text/html,x"])
      expect(originalJobUrl(bad)).toBeUndefined();
  });
  it("names the RSS board and follows links only where the terms ask for it", () => {
    expect(jobSourceName("REMOTE_RSS", "https://remotefirstjobs.com/jobs/1")).toBe("Remote First Jobs");
    expect(jobSourceName("REMOTE_RSS", "https://example.com/1")).toBe("Remote RSS");
    expect(linkRel("REMOTEOK")).not.toContain("nofollow");
    expect(linkRel("JOBICY")).toContain("nofollow");
  });
});

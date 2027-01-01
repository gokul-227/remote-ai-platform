import { expect, it } from "vitest";
import api from "./api";

// Profile photos, post pictures, CVs and meeting files all go through this: a form must stay a form.
it("sends a form with a file as a form, not as JSON", async () => {
  const form = new FormData();
  form.append("file", new File(["x"], "cv.pdf", { type: "application/pdf" }));
  let sent: unknown, type: unknown, timeout: number | undefined;
  await api.post("/files/upload", form, {
    adapter: async (config) => {
      sent = config.data;
      type = config.headers.get("Content-Type");
      timeout = config.timeout;
      return { data: {}, status: 200, statusText: "OK", headers: {}, config };
    },
  });
  expect(sent).toBeInstanceOf(FormData);
  expect(String(type ?? "")).not.toContain("json");
  expect(timeout).toBeGreaterThanOrEqual(120_000);
});

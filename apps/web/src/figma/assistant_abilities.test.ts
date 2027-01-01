import { expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import { plainAbility } from "./assistant/Assistant";

it("shows people the plain part of a tool description, not ids, enums or screen names", () => {
  expect(plainAbility("Take me to a screen. screen must be one of: home, feed, notifysettings, privacydata")).toBe(
    "Take me to a screen.",
  );
  expect(plainAbility("Create a Doc, Sheet or Slides file (kind DOC/SHEET/SLIDES) with a title.")).toBe(
    "Create a Doc, Sheet or Slides file with a title.",
  );
  expect(plainAbility("Publish a post on my feed (visibility PUBLIC, CONNECTIONS or PRIVATE).")).toBe(
    "Publish a post on my feed.",
  );
  expect(plainAbility("Post a message in one of my channels (by channel id).")).toBe("Post a message in one of my channels.");
  expect(plainAbility("List my channels with unread counts and their ids.")).toBe("List my channels with unread counts.");
  expect(plainAbility("People I'm connected with, with their ids.")).toBe("People I'm connected with.");
  expect(plainAbility("Send a connection request to a member by user id.")).toBe("Send a connection request to a member.");
  expect(plainAbility("Apply to a job by id, with an optional cover note.")).toBe("Apply to a job, with an optional cover note.");
  expect(plainAbility("Find open remote jobs by keyword.")).toBe("Find open remote jobs by keyword.");
  expect(plainAbility("Draft a message for the user to edit (never sent).")).toBe("Draft a message for you to edit (never sent).");
  expect(plainAbility("Read file metadata using current permissions.")).toBe("Read details of a file you can open.");
  expect(plainAbility("Create a folder in an authorized space.")).toBe("Create a folder in a space.");
});

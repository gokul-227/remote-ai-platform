import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Composer, MessageText } from "./Composer";

function Harness({ onSend }: { onSend: (v: string) => void }) {
  const [v, setV] = useState("");
  return <Composer label="Message" value={v} onChange={setV} onSend={() => onSend(v)} />;
}

describe("Composer", () => {
  it("formats the selection, inserts emoji and sends on Enter", () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(box).toHaveValue("**text**");
    fireEvent.click(screen.getByRole("button", { name: "Emoji" }));
    fireEvent.click(screen.getByRole("button", { name: "Insert 🎉" }));
    expect((box as HTMLTextAreaElement).value).toContain("🎉");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("renders markup as elements, never HTML, and drops unsafe links", () => {
    const { container } = render(
      <MessageText
        text={
          "**hi** _there_ `x`\n- one\n```\ncode()\n```\n[ok](https://a.example) [bad](javascript:alert(1)) <b>raw</b>"
        }
      />,
    );
    expect(container.querySelector("strong")?.textContent).toBe("hi");
    expect(container.querySelector("em")?.textContent).toBe("there");
    expect(container.querySelector("li")?.textContent).toBe("one");
    expect(container.querySelector("pre")?.textContent).toBe("code()");
    expect(screen.getByRole("link", { name: "ok" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/a\.example/),
    );
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });
});

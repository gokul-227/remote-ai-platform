import type { EditorProps } from "./model";
import { Group, Tool, type RibbonTab } from "./ribbon";

export function reviewTab(openPanel: EditorProps["openPanel"]): RibbonTab {
  return {
    key: "review",
    label: "Review",
    body: (
      <>
        <Group label="Comments">
          <Tool label="Show comments" text="Comments" icon="comment" big on={() => openPanel("comments")} />
        </Group>
        <Group label="Changes">
          <Tool label="Show version history" text="History" icon="history" big on={() => openPanel("versions")} />
        </Group>
      </>
    ),
  };
}

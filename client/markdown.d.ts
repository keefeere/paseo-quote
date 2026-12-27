import type { ComponentType } from "react";

declare const Native: ComponentType<{
  markdown: string;
  flavor: "github";
  selectable: boolean;
  enableTaskListItemToggle: boolean;
  markdownStyle: Record<string, unknown>;
  onLinkPress: (e: { url: string }) => void;
  selectionMenuConfig: Record<string, unknown>;
  contextMenuItems: Array<{ text: string; onPress: (e: { text: string }) => void }>;
}>;
export default Native;

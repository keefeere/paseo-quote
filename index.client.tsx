import { androidSelection } from "./client/android";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { SideChatPanel } from "./client/side-chat-panel";
import { installSelectionBar } from "./client/web";
import { messages } from "./client/messages";

export default function contribute(client: PluginClientContext) {
  const removePanel = client.addWorkspacePanel({
    id: "side-chat",
    title: messages.message("panelTitle"),
    icon: "MessagesSquare",
    context: "agent",
    locations: ["explorer", "workspace"],
    Component: SideChatPanel,
  });
  const removeBar = installSelectionBar(client);
  const stopAndroid = androidSelection(client);
  return () => {
    stopAndroid?.();
    removeBar();
    removePanel();
  };
}

import { messages } from "./messages";
import { draftParts } from "./draft";
import { copyText, Markdown, TextInput } from "@getpaseo/plugin/client/react-native";
import {
  Platform,
  UIManager,
  Text,
  View,
  Pressable,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Linking,
} from "react-native";
import { useRef, useState, Component, type ReactNode } from "react";
import {
  useComposers,
  type PluginClientContext,
  type PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import { z } from "zod";
type NativeView = typeof import("./markdown").default;
let NativeText: NativeView;
import { startSideChat, sendReply } from "./actions";
import { formatQuote, joinParagraph } from "./format";
const schema = z.object({
  text: z.string(),
  header: z.string().optional(),
  label: z.string().optional(),
});
const kind = "quote-android-text";
type Props = PluginTimelineItemProps<z.infer<typeof schema>> & {
  client: PluginClientContext;
};
class Fallback extends Component<{ text: string; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Markdown>{this.props.text}</Markdown>
    ) : (
      this.props.children
    );
  }
}
export function androidSelection(client: PluginClientContext) {
  if (Platform.OS !== "android" || typeof useComposers !== "function") return;
  if (!client.addTimelineTransformer || !client.addTimelineRenderer) return;
  try {
    if (!UIManager.hasViewManagerConfig("EnrichedMarkdown")) return;
    NativeText = require("./markdown").default;
  } catch {
    return;
  }
  const stopView = client.addTimelineRenderer({
    kind,
    version: 1,
    schema,
    Component: (props) => (
      <Fallback text={props.item.data.text}>
        <Message {...props} client={client} key={props.agentId} />
      </Fallback>
    ),
  });
  const stopTransform = client.addTimelineTransformer({
    id: "quote-selection",
    query: { itemType: "assistant_message" },
    transform({ item, phase }) {
      if (phase === "complete") {
        const parts = draftParts(item.text);
        if (parts)
          return {
            items: parts.map((data) => ({
              type: "plugin" as const,
              kind,
              version: 1,
              data,
            })),
          };
      }
      if (
        phase !== "complete" ||
        !item.text.trim() ||
        /!\[|(?:```|~~~)\s*(?:ui|app|mermaid)\b|<img\b/i.test(item.text)
      )
        return;
      return {
        items: [
          { type: "plugin", kind, version: 1, data: { text: item.text } },
        ],
      };
    },
  });
  return () => {
    stopTransform();
    stopView();
  };
}
function Message({ agentId, client, theme, item }: Props) {
  const c = theme.colors;
  const zh = Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh");
  const t = (key: Parameters<typeof messages.message>[0], chinese: string) =>
    zh ? chinese : client.i18n.t(messages, key);
  const [source, toggle] = useState(false);
  const { text, header, label } = item.data;
  const fence = "`".repeat(
    (source ? text.match(/`+/g) ?? [] : []).reduce(
      (n, x) => Math.max(n, x.length + 1),
      3
    )
  );
  const [card, set] = useState<{ action: string; quote: string } | null>(null);
  const [draft, edit] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const [composer] = useComposers({ agentId });
  const fail = (e: unknown) =>
    Alert.alert("Quote", e instanceof Error ? e.message : String(e));
  function append(block: string) {
    if (!composer) throw Error(t("errorMessageBox", "当前对话不可用"));
    const prompt = composer.prompt;
    const next = prompt + joinParagraph(prompt, block);
    composer.setPrompt(next);
    void composer
      .focus({ selection: { start: next.length, end: next.length } })
      .catch(() => Alert.alert(zh ? "已加入草稿，请点输入框继续" : "Tap the message box to continue editing."));
  }
  function pick(action: string, text: string) {
    if (!text.trim() || lock.current) return;
    const quote = formatQuote({ text, code: null });
    try {
      if (action === "quote") append(quote + "\n\n");
      else {
        edit("");
        set({ action, quote });
      }
    } catch (e) {
      fail(e);
    }
  }
  async function submit(add: boolean) {
    if (!card || !draft.trim() || lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const body = card.quote + "\n\n" + draft.trim();
      if (add) append(body);
      else if (card.action === "sideChat") {
        const side = await startSideChat(client, {
          agentId,
          quote: card.quote,
          question: draft,
        });
        set(null);
        try {
          client.openPanel("side-chat", { ...side, location: "explorer" });
        } catch {
          Alert.alert(t("sideChatNotShown", "已创建支线，请在工作区打开"));
        }
      } else await sendReply(client, agentId, body, "steer");
      set(null);
      edit("");
    } catch (e) {
      fail(e);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const button = (label: string, fn: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={fn}
      style={{ padding: 12, opacity: busy || disabled ? 0.45 : 1 }}
    >
      <Text style={{ fontSize: 16, color: c.accent }}>{label}</Text>
    </Pressable>
  );
  const body = (
    <NativeText
      markdown={source ? fence + "\n" + text + "\n" + fence : text}
      flavor="github"
      selectable
      enableTaskListItemToggle={false}
      markdownStyle={{
        h1: { color: c.foreground, fontSize: 24 },
        h2: { color: c.foreground, fontSize: 21 },
        h3: { color: c.foreground, fontSize: 19 },
        h4: { color: c.foreground },
        h5: { color: c.foreground },
        h6: { color: c.foreground },
        list: {
          color: c.foreground,
          markerColor: c.foregroundMuted,
          fontSize: 16,
          lineHeight: 24,
        },
        blockquote: { color: c.foregroundMuted, backgroundColor: c.surface2 },
        table: {
          color: c.foreground,
          headerTextColor: c.foreground,
          headerBackgroundColor: c.surface2,
          rowEvenBackgroundColor: c.surface0,
          rowOddBackgroundColor: c.surface0,
          borderColor: c.border,
        },
        paragraph: { fontSize: 16, lineHeight: 24, color: c.foreground },
        link: { color: c.accent },
        code: { color: c.foreground, backgroundColor: c.surface2 },
        codeBlock: { color: c.foreground, backgroundColor: c.surface2 },
      }}
      onLinkPress={({ url }) => {
        if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(fail);
      }}
      selectionMenuConfig={{
        copy: { label: zh ? "复制" : "Copy" },
        copyAsMarkdown: { label: t("copy", "复制 Markdown") },
      }}
      contextMenuItems={(["quote", "reply", "sideChat"] as const).map((action) => ({
        text: t(action, { quote: "引用", reply: "回复", sideChat: "支线" }[action]),
        onPress: ({ text }) => pick(action, text),
      }))}
    />
  );
  return (
    <>
      {header === undefined ? (
        body
      ) : (
        <View
          style={{
            borderWidth: 1,
            borderColor: c.border,
            padding: 12,
            gap: 12,
            backgroundColor: c.surface0,
            borderRadius: 8,
          }}
        >
          <Text
            style={{ fontWeight: "600", fontSize: 18, color: c.foreground }}
          >
            {header}
          </Text>
          <View
            style={{
              backgroundColor: c.surface2,
              paddingHorizontal: 10,
              borderRadius: 6,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: c.foregroundMuted }}
              >
                {label}
              </Text>
              {button(source ? "Preview" : "Source", () => toggle(!source))}
              {button("Copy", () => void copyText(text).catch(fail))}
            </View>
            <View style={{ paddingVertical: 10 }}>{body}</View>
          </View>
        </View>
      )}
      {card && (
        <Modal
          visible
          transparent
          onRequestClose={() => {
            if (!lock.current) set(null);
          }}
        >
          <KeyboardAvoidingView
            behavior="height"
            style={{
              flex: 1,
              justifyContent: "center",
              padding: 14,
              backgroundColor: "#0005",
            }}
          >
            <View
              style={{
                backgroundColor: c.surface0,
                padding: 14,
                gap: 12,
                borderRadius: 10,
              }}
            >
              <Text
                style={{ fontSize: 17, color: c.foreground, fontWeight: "600" }}
              >
                {card.action}
              </Text>
              <Text
                numberOfLines={3}
                style={{ color: c.foregroundMuted, fontSize: 15 }}
              >
                {card.quote}
              </Text>
              <TextInput
                autoFocus
                multiline
                editable={!busy}
                value={draft}
                onChangeText={edit}
                placeholder={
                  card.action === "sideChat" ? t("sidePlaceholder", "只在支线里提问") : t("replyPlaceholder", "写下回复")
                }
                placeholderTextColor={c.foregroundMuted}
                style={{
                  fontSize: 16,
                  color: c.foreground,
                  backgroundColor: c.surface2,
                  minHeight: 68,
                  maxHeight: 144,
                  padding: 10,
                }}
              />
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "flex-end",
                }}
              >
                {button(t("cancel", "取消"), () => set(null))}
                {card.action === "reply" &&
                  button(t("addToChat", "加入草稿"), () => void submit(true), !draft.trim())}
                {button(
                  busy
                    ? t("loading", "处理中…")
                    : card.action === "reply"
                    ? t("send", "发送")
                    : t("ask", "在支线提问"),
                  () => void submit(false),
                  !draft.trim()
                )}
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </>
  );
}

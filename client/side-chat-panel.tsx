import { type PluginAgentPanelProps, useAgent, usePaseo, useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./messages";
import { ScrollView, TextInput } from "@getpaseo/plugin/client/react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Platform,
  Pressable,
  Text,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
} from "react-native";
import { readTurns } from "./actions";
import type { ChatTurn } from "./format";

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function SideChatPanel({ theme, layout, agentId, navigation }: PluginAgentPanelProps) {
  const { t } = useTranslation(messages);
  const paseo = usePaseo();
  const agent = useAgent(agentId, (snapshot) => ({
    status: snapshot.status,
    title: snapshot.title,
  }));
  const [turns, setTurns] = useState<ChatTurn[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // History, then a refetch at most every 250 ms while the side agent streams.
  // The projected timeline arrives with streamed chunks already merged.
  useEffect(() => {
    const handle = paseo.agents.ref(agentId);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = () => {
      timer = null;
      readTurns(handle, 200).then(
        (next) => {
          if (!cancelled) setTurns(next);
        },
        (cause) => {
          if (!cancelled) setError(message(cause));
        },
      );
    };
    load();
    const unsubscribe = handle.timeline.subscribe(() => {
      if (timer === null) timer = setTimeout(load, 250);
    });
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      unsubscribe();
    };
  }, [paseo, agentId]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await paseo.agents.ref(agentId).send(text);
      setDraft("");
    } catch (cause) {
      setError(message(cause));
    } finally {
      setSending(false);
    }
  }, [agentId, draft, paseo, sending]);

  const onKeyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      if (Platform.OS !== "web") return;
      const native = event.nativeEvent as TextInputKeyPressEventData & {
        shiftKey?: boolean;
        isComposing?: boolean;
      };
      if (native.key !== "Enter" || native.shiftKey || native.isComposing) return;
      event.preventDefault();
      void send();
    },
    [send],
  );

  const styles = useMemo(() => {
    const pad = layout.compact ? 12 : 14;
    return {
      screen: { flex: 1, backgroundColor: theme.colors.surface0 },
      header: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: pad,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      title: { flex: 1, color: theme.colors.foreground, fontSize: 13, fontWeight: "600" as const },
      status: { color: theme.colors.foregroundMuted, fontSize: 12 },
      link: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
      linkText: { color: theme.colors.accent, fontSize: 12, fontWeight: "500" as const },
      list: { flex: 1 },
      listContent: { padding: pad, gap: 14 },
      userTurn: {
        alignSelf: "flex-end" as const,
        maxWidth: "92%" as const,
        padding: 10,
        borderRadius: 10,
        gap: 6,
        backgroundColor: theme.colors.surface2,
      },
      muted: { color: theme.colors.foregroundMuted, fontSize: 12 },
      error: { color: theme.colors.statusDanger, fontSize: 12, paddingHorizontal: pad },
      composer: {
        flexDirection: "row" as const,
        alignItems: "flex-end" as const,
        gap: 8,
        padding: pad,
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
      },
      input: {
        flex: 1,
        minHeight: 38,
        maxHeight: 160,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderWidth: 1,
        borderRadius: 8,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        color: theme.colors.foreground,
        fontSize: 13,
      },
      send: {
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 8,
        backgroundColor: theme.colors.accent,
      },
      sendText: { color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" as const },
    };
  }, [theme, layout.compact]);

  const running = agent?.status === "running" || agent?.status === "initializing";
  const canSend = Boolean(draft.trim()) && !sending;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {agent?.title ?? t("panelTitle")}
        </Text>
        {running ? <Text style={styles.status}>{t("thinking")}</Text> : null}
        {navigation ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("openAsTabLabel")}
            onPress={() => navigation.openAgent({ agentId })}
            style={styles.link}
          >
            <Text style={styles.linkText}>{t("openAsTab")}</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        ref={scroll}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {turns === null ? <Text style={styles.muted}>{t("loading")}</Text> : null}
        {turns?.map((turn, index) => (
          <View key={index} style={turn.role === "user" ? styles.userTurn : undefined}>
            <Markdown>{turn.text}</Markdown>
          </View>
        ))}
      </ScrollView>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.composer}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onKeyPress={onKeyPress}
          placeholder={t("followUpPlaceholder")}
          placeholderTextColor={theme.colors.foregroundMuted}
          multiline
          editable={!sending}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("sendLabel")}
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={() => void send()}
          style={[styles.send, !canSend && { opacity: 0.45 }]}
        >
          <Text style={styles.sendText}>{t("send")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

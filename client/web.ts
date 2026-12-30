import type { PluginClientContext, PluginComposer } from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/react-native";
import { Platform } from "react-native";
import { sendReply, startSideChat, type SendBehavior, type SideChat } from "./actions";
import { messages } from "./messages";
import { formatQuote, formatReply, joinParagraph, type QuoteSource } from "./format";

/*
 * The selection bar: Quote, Reply, Side chat, and Copy for text selected in a
 * chat, a terminal, or a file panel (Markdown preview, source view).
 *
 * A chat quotes into its own message box. A terminal or a file has no agent of
 * its own, so the bar targets the agent on screen beside it, or else the agent
 * the user last worked with in this workspace; see `resolveTarget`.
 *
 * Web and desktop only. iOS and Android route selection through the platform
 * menu, which a plugin cannot extend.
 *
 * Plugins have no composer API and no portal, so this module drives the host
 * DOM directly. Every host selector it relies on is listed below; when a Paseo
 * release renames one, this list is the place to fix.
 *
 * The bar lives in a shadow root on `document.body`: the chat clips and
 * translates its content, and the host's global CSS would otherwise restyle the
 * bar. The reply field is the one exception. It is a light-DOM textarea slotted
 * into the shadow tree, because the host's keyboard shortcuts classify the
 * event target: a textarea reads as "editable", while anything inside a shadow
 * root reads as the shadow host, where Escape interrupts the agent and Space
 * toggles voice.
 */

// ---------------------------------------------------------------------------
// Host DOM contract (Paseo 0.17)

/** One chat transcript. Inactive tabs keep theirs mounted with `display: none`. */
const CHAT_SCROLL = '[data-testid="agent-chat-scroll"]';
/** The legacy composer textarea. Every retained chat has one, visible or not. */
const COMPOSER = "textarea[data-composer-input]";
/** The rich-text PromptEditor (ProseMirror). */
const PROMPT_EDITOR = "[data-prompt-editor]";
/** Read-only composer surface when editing is unavailable. */
const READONLY_COMPOSER = '[data-testid="composer-readonly-content"]';
/** A split-view pane; its tab row names the agent whose chat it shows. */
const PANE = '[data-testid^="workspace-pane-"]';
const ACTIVE_AGENT_TAB = '[data-testid^="workspace-tab-agent_"][aria-selected="true"]';
const AGENT_TAB_PREFIX = "workspace-tab-agent_";
/** Markdown serialization hints the host puts on rendered assistant messages. */
const CODE_BLOCK = '[data-paseo-markdown-tag="pre"]';
const CODE_SPAN = '[data-paseo-markdown-tag="code"]';
const CODE_LANGUAGE_ATTRIBUTE = "data-paseo-markdown-language";
/** Monospace surfaces such as tool output and the source view. */
const CODE_SURFACE = "[data-pmono]";
/** A file panel: Markdown preview or the source view. */
const FILE_PANE = '[data-testid="workspace-file-pane"]';
/**
 * The xterm root. Its selection is drawn, not DOM, but xterm answers a `copy`
 * event on this element with the selected text.
 */
const TERMINAL = ".xterm";
/** The selected tab of a pane; its test id names the target, such as `file_<path>`. */
const SELECTED_TAB = '[data-testid^="workspace-tab-"][aria-selected="true"]';
const FILE_TAB_PREFIX = "workspace-tab-file_";
const TERMINAL_TAB_PREFIX = "workspace-tab-terminal_";
/** Any agent tab, selected or not. */
const AGENT_TAB = '[data-testid^="workspace-tab-agent_"]';

// ---------------------------------------------------------------------------
// The DOM this module uses. The plugin typechecks without the DOM library.

interface DomRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

interface DomEvent {
  readonly type: string;
  readonly target: DomNode | null;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

interface DomPointerEvent extends DomEvent {
  readonly pointerType?: string;
  readonly clientX: number;
  readonly clientY: number;
}

interface DomKeyboardEvent extends DomEvent {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly isComposing: boolean;
}

type DomListener = (event: DomEvent) => void;

interface DomEventTarget {
  addEventListener(type: string, listener: DomListener, capture?: boolean): void;
  removeEventListener(type: string, listener: DomListener, capture?: boolean): void;
  dispatchEvent(event: DomEvent): boolean;
}

interface DomNode extends DomEventTarget {
  readonly nodeType: number;
  readonly parentElement: DomElement | null;
  readonly isConnected: boolean;
}

interface DomStyle {
  setProperty(name: string, value: string, priority?: string): void;
  readonly color: string;
  readonly backgroundColor: string;
  readonly fontFamily: string;
}

interface DomElement extends DomNode {
  readonly style: DomStyle;
  readonly offsetWidth: number;
  readonly offsetHeight: number;
  textContent: string | null;
  innerHTML: string;
  hidden: boolean;
  closest(selector: string): DomElement | null;
  matches(selector: string): boolean;
  querySelector(selector: string): DomElement | null;
  querySelectorAll(selector: string): ArrayLike<DomElement>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  appendChild<Child extends DomNode>(child: Child): Child;
  contains(node: DomNode | null): boolean;
  remove(): void;
  getClientRects(): ArrayLike<DomRect>;
  attachShadow(init: { mode: "open" }): DomShadowRoot;
  focus(options?: { preventScroll?: boolean }): void;
}

interface DomButton extends DomElement {
  disabled: boolean;
}

interface DomShadowRoot {
  innerHTML: string;
  querySelector(selector: string): DomElement | null;
}

interface DomTextArea extends DomElement {
  value: string;
  placeholder: string;
  rows: number;
  readOnly: boolean;
  disabled: boolean;
  scrollTop: number;
  readonly scrollHeight: number;
  setSelectionRange(start: number, end: number): void;
}

interface DomRange {
  readonly startContainer: DomNode;
  readonly endContainer: DomNode;
  readonly commonAncestorContainer: DomNode;
  getClientRects(): ArrayLike<DomRect>;
  getBoundingClientRect(): DomRect;
}

interface DomSelection {
  readonly isCollapsed: boolean;
  readonly rangeCount: number;
  getRangeAt(index: number): DomRange;
  toString(): string;
}

interface DomDataTransfer {
  getData(format: string): string;
}

declare const window: DomEventTarget & {
  readonly innerWidth: number;
  readonly innerHeight: number;
  getSelection(): DomSelection | null;
  getComputedStyle(element: DomElement): DomStyle;
  setTimeout(callback: () => void, ms: number): number;
  clearTimeout(handle: number): void;
};
declare const document: DomEventTarget & {
  readonly body: DomElement;
  querySelectorAll(selector: string): ArrayLike<DomElement>;
  createElement(tag: "div"): DomElement;
  createElement(tag: "textarea"): DomTextArea;
  execCommand(command: "insertText", showUi: boolean, value: string): boolean;
};
declare const Event: new (type: string, init?: { bubbles?: boolean }) => DomEvent;
declare const DataTransfer: new () => DomDataTransfer;
declare const ClipboardEvent: new (
  type: string,
  init: { bubbles: boolean; cancelable: boolean; clipboardData: DomDataTransfer },
) => DomEvent;

declare const localStorage: { getItem(key: string): string | null };
declare const navigator: { readonly userAgent: string };

const ELEMENT_NODE = 1;

/** Where the app keeps Settings; the legacy key predates the current one. */
const APP_SETTINGS_KEYS = ["@paseo:app-settings", "@paseo:settings"];

/** Settings → Sending → Default send, as the composer reads it. */
function readSendBehavior(): SendBehavior {
  for (const key of APP_SETTINGS_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const value = (JSON.parse(raw) as { sendBehavior?: unknown }).sendBehavior;
      return value === "interrupt" || value === "queue" ? value : "steer";
    } catch {
      // Unreadable settings fall through to the app's own default.
    }
  }
  return "steer";
}

/** Only called on the web, where `navigator` exists. */
function modKey(): string {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";
}

// ---------------------------------------------------------------------------
// Reading a selection

type Surface = "chat" | "file" | "terminal";

interface Snapshot {
  surface: Surface;
  source: QuoteSource;
  /** Rendered text, for the preview. */
  preview: string;
  first: DomRect;
  last: DomRect;
  /** Where the selection's text is taken from; supplies the popup colors. */
  anchor: DomElement;
  /** The chat's own message box. Null outside a chat: those insert through the composer API. */
  composer: DomTextArea | null;
  agentId: string | null;
  /** Quote and Add can land somewhere. */
  insertable: boolean;
  /** The target agent's tab title, shown for selections outside a chat. */
  targetLabel: string | null;
  /** The file or terminal the text came from; becomes the quote's caption. */
  origin: Origin | null;
}

interface Origin {
  kind: "file" | "terminal";
  /** File path or terminal title; null when the pane does not say. */
  name: string | null;
}

/** Where the pointer was released; the only position a terminal selection has. */
interface Pointer {
  x: number;
  y: number;
  target: DomNode | null;
}

/** The agent a selection outside a chat goes to. */
interface Target {
  agentId: string;
  label: string | null;
}

function elementOf(node: DomNode | null): DomElement | null {
  if (!node) return null;
  return node.nodeType === ELEMENT_NODE ? (node as DomElement) : node.parentElement;
}

/** The chat transcript or file panel an element belongs to. */
function surfaceRoot(element: DomElement | null): { surface: Surface; root: DomElement } | null {
  const chat = element?.closest(CHAT_SCROLL);
  if (chat) return { surface: "chat", root: chat };
  const file = element?.closest(FILE_PANE);
  if (file && !element!.closest("textarea, input")) return { surface: "file", root: file };
  return null;
}

/** The selection the user just made, in the DOM or, failing that, in a terminal. */
function readSnapshot(
  ignore: DomElement,
  pointer: Pointer | null,
  remembered: string | null,
  canInsert: (agentId: string) => boolean,
): Snapshot | null {
  return (
    readDomSnapshot(ignore, remembered, canInsert) ??
    (pointer ? readTerminalSnapshot(pointer, remembered) : null)
  );
}

/**
 * The live DOM selection, or null unless it is non-empty and both of its ends
 * sit in the same chat transcript or file panel.
 */
function readDomSnapshot(
  ignore: DomElement,
  remembered: string | null,
  canInsert: (agentId: string) => boolean,
): Snapshot | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const preview = selection.toString().trim();
  if (!preview) return null;

  const range = selection.getRangeAt(0);
  const start = elementOf(range.startContainer);
  const end = elementOf(range.endContainer);
  if (!start || !end || ignore.contains(start)) return null;
  const surface = surfaceRoot(start);
  if (!surface || surfaceRoot(end)?.root !== surface.root) return null;

  const rects = range.getClientRects();
  const bounds = range.getBoundingClientRect();
  const first = rects.length > 0 ? rects[0]! : bounds;
  const last = rects.length > 0 ? rects[rects.length - 1]! : bounds;
  if (first.width === 0 && first.height === 0) return null;

  const source = readSource(selection, range, start);
  if (surface.surface === "chat") {
    const composer = usableComposer(nearestUnique(surface.root, COMPOSER) as DomTextArea | null);
    const agentId = agentIdOf(nearestUnique(surface.root, ACTIVE_AGENT_TAB));
    const promptEditor = nearestUnique(surface.root, PROMPT_EDITOR);
    const readOnly =
      promptEditor?.getAttribute("aria-readonly") === "true" ||
      Boolean(nearestUnique(surface.root, READONLY_COMPOSER));
    return {
      surface: "chat",
      source,
      preview,
      first,
      last,
      anchor: start,
      composer,
      agentId,
      insertable: Boolean(composer) || Boolean(agentId && !readOnly && canInsert(agentId)),
      targetLabel: null,
      origin: null,
    };
  }
  const path = selectedTabId(start, FILE_TAB_PREFIX);
  if (source.code && path) source.code = { language: languageOf(path) };
  return withTarget(
    {
      surface: "file",
      source,
      preview,
      first,
      last,
      anchor: start,
      origin: { kind: "file", name: path },
    },
    remembered,
  );
}

/** The selected tab of the pane holding `element`. */
function selectedTab(element: DomElement): DomElement | null {
  const pane = element.closest(PANE);
  return pane ? Array.from(pane.querySelectorAll(SELECTED_TAB)).find(isVisible) ?? null : null;
}

/** What the selected tab's test id says after `prefix`, when it is that kind of tab. */
function selectedTabId(element: DomElement, prefix: string): string | null {
  const testId = selectedTab(element)?.getAttribute("data-testid");
  return testId?.startsWith(prefix) ? testId.slice(prefix.length) || null : null;
}

const FILENAME_LANGUAGES: Record<string, string> = {
  dockerfile: "dockerfile",
  makefile: "makefile",
};
const EXTENSION_LANGUAGES: Record<string, string> = {
  md: "markdown",
  yml: "yaml",
  mjs: "js",
  cjs: "js",
  h: "c",
  hpp: "cpp",
};

/** A fence language for `path`: its extension, which most highlighters accept. */
function languageOf(path: string): string | null {
  const base = (path.split(/[\\/]/).pop() ?? "").toLowerCase();
  const known = FILENAME_LANGUAGES[base];
  if (known) return known;
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return null;
  const extension = base.slice(dot + 1);
  if (!/^[a-z0-9+#-]{1,12}$/.test(extension)) return null;
  return EXTENSION_LANGUAGES[extension] ?? extension;
}

/** The terminal selection under `pointer`, read through xterm's own copy handler. */
function readTerminalSnapshot(pointer: Pointer, remembered: string | null): Snapshot | null {
  const terminal = elementOf(pointer.target)?.closest(TERMINAL) ?? null;
  if (!terminal) return null;
  const text = hostMarkdown(terminal);
  const preview = text?.trim();
  if (!text || !preview) return null;
  const at: DomRect = {
    left: pointer.x,
    right: pointer.x,
    top: pointer.y - 9,
    bottom: pointer.y + 9,
    width: 0,
    height: 18,
  };
  const tab = selectedTabId(terminal, TERMINAL_TAB_PREFIX) ? selectedTab(terminal) : null;
  const name = tab?.textContent?.replace(/\s+/g, " ").trim() || null;
  return withTarget(
    {
      surface: "terminal",
      origin: { kind: "terminal", name },
      source: { text, code: { language: "console" } },
      preview,
      first: at,
      last: at,
      anchor: terminal,
    },
    remembered,
  );
}

function withTarget(
  base: Pick<
    Snapshot,
    "surface" | "source" | "preview" | "first" | "last" | "anchor" | "origin"
  >,
  remembered: string | null,
): Snapshot {
  const target = resolveTarget(remembered);
  return {
    ...base,
    composer: null,
    agentId: target?.agentId ?? null,
    insertable: Boolean(target),
    targetLabel: target?.label ?? null,
  };
}

/**
 * The agent a terminal or file selection goes to:
 * 1. the one agent shown in another split pane;
 * 2. else the agent the user last worked with, while its tab is open here;
 * 3. else none, and only Copy stays enabled.
 * With several agents on screen, the remembered one wins when it is among them;
 * otherwise there is no answer, because a wrong one is worse.
 */
function resolveTarget(remembered: string | null): Target | null {
  const onScreen = visibleAll(ACTIVE_AGENT_TAB)
    .map(agentIdOf)
    .filter((id): id is string => id !== null);
  const unique = [...new Set(onScreen)];
  let agentId: string | null = null;
  if (unique.length === 1) agentId = unique[0]!;
  else if (remembered && (unique.length === 0 || unique.includes(remembered))) agentId = remembered;
  if (!agentId) return null;
  const tab = visibleAll(AGENT_TAB).find((candidate) => agentIdOf(candidate) === agentId);
  if (!tab) return null;
  return { agentId, label: tab.textContent?.replace(/\s+/g, " ").trim() || null };
}

function visibleAll(selector: string): DomElement[] {
  return Array.from(document.querySelectorAll(selector)).filter(isVisible);
}

/**
 * The first visible match walking up from `from`, stopping at its pane. Two
 * visible matches at the same level mean two chats share it: no answer beats a
 * wrong one.
 */
function nearestUnique(from: DomElement, selector: string): DomElement | null {
  for (let node = from.parentElement; node; node = node.parentElement) {
    const visible = Array.from(node.querySelectorAll(selector)).filter(isVisible);
    if (visible.length === 1) return visible[0]!;
    if (visible.length > 1 || node.matches(PANE)) return null;
  }
  return null;
}

function isVisible(element: DomElement): boolean {
  return element.getClientRects().length > 0;
}

function usableComposer(input: DomTextArea | null): DomTextArea | null {
  return input && !input.readOnly && !input.disabled ? input : null;
}

function agentIdOf(tab: DomElement | null): string | null {
  const testId = tab?.getAttribute("data-testid");
  return testId?.startsWith(AGENT_TAB_PREFIX) ? testId.slice(AGENT_TAB_PREFIX.length) || null : null;
}

/**
 * The agent whose tab or chat `element` sits in: the agent tab itself, or the
 * selected agent tab of its pane.
 */
function agentAt(element: DomElement | null): string | null {
  if (!element) return null;
  const tab = agentIdOf(element.closest(AGENT_TAB));
  if (tab) return tab;
  const pane = element.closest(PANE);
  const active = pane ? Array.from(pane.querySelectorAll(ACTIVE_AGENT_TAB)).find(isVisible) : null;
  return agentIdOf(active ?? null);
}

function readSource(selection: DomSelection, range: DomRange, start: DomElement): QuoteSource {
  const common = elementOf(range.commonAncestorContainer);
  const block = common?.closest(CODE_BLOCK) ?? null;
  const inCode = Boolean(block || common?.closest(CODE_SPAN) || common?.closest(CODE_SURFACE));
  const code = inCode ? { language: block?.getAttribute(CODE_LANGUAGE_ATTRIBUTE) ?? null } : null;
  return { text: hostMarkdown(start) ?? selection.toString(), code };
}

/**
 * The selection as Markdown, from the host's own copy handler.
 *
 * Assistant messages carry a copy handler that turns the selection back into
 * Markdown: lists, tables, emphasis, and fences survive. A synthetic copy event
 * with a private DataTransfer runs that handler without touching the system
 * clipboard. Selections the handler does not own come back null.
 */
function hostMarkdown(target: DomElement): string | null {
  if (typeof ClipboardEvent === "undefined" || typeof DataTransfer === "undefined") return null;
  try {
    const clipboardData = new DataTransfer();
    const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
    target.dispatchEvent(event);
    if (!event.defaultPrevented) return null;
    const text = clipboardData.getData("text/plain");
    return text.trim() ? text : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Writing into the composer

/**
 * Appends `snippet` as a new paragraph, leaves the caret after it, and reports
 * whether the composer took it.
 *
 * `insertText` goes through the browser's editing path, so the host's change
 * handler sees a real edit and the step is one undo. The native value setter
 * plus a bubbling `input` event is the fallback; a value check guards both.
 */
function appendToComposer(input: DomTextArea, snippet: string): boolean {
  if (!input.isConnected) return false;
  const before = input.value;
  const insert = joinParagraph(before, snippet);
  const next = before + insert;

  input.focus({ preventScroll: true });
  input.setSelectionRange(before.length, before.length);
  let landed = document.execCommand("insertText", false, insert) && input.value === next;
  if (!landed && input.value === before) {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set;
    setter?.call(input, next);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    landed = input.value === next;
  }
  if (!landed) return false;
  input.setSelectionRange(next.length, next.length);
  input.scrollTop = input.scrollHeight;
  return true;
}

// ---------------------------------------------------------------------------
// Colors, read from the chat itself so the bar follows every theme

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba | null {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((part) => Number.isNaN(part))) return null;
  return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
}

function css([r, g, b]: Rgba, alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

function mix(a: Rgba, b: Rgba, amount: number): Rgba {
  return [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
    1,
  ];
}

function luminance([r, g, b]: Rgba): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function applyPalette(host: DomElement, anchor: DomElement): void {
  const style = window.getComputedStyle(anchor);
  let foreground = parseColor(style.color) ?? [220, 220, 220, 1];
  let background: Rgba | null = null;
  for (let node: DomElement | null = anchor; node && !background; node = node.parentElement) {
    const color = parseColor(window.getComputedStyle(node).backgroundColor);
    if (color && color[3] > 0.95) background = color;
  }
  background ??= luminance(foreground) > 0.5 ? [24, 24, 27, 1] : [250, 250, 250, 1];
  const dark = luminance(background) < 0.5;
  // A canvas surface such as xterm draws its text itself; its CSS color is inherited
  // from the page and may not contrast with its background.
  if (Math.abs(luminance(foreground) - luminance(background)) < 0.4) {
    foreground = dark ? [230, 230, 232, 1] : [24, 24, 27, 1];
  }
  const surface = mix(background, foreground, dark ? 0.07 : 0.025);

  const tokens: Array<[string, string]> = [
    ["--pq-fg", css(foreground)],
    ["--pq-muted", css(foreground, 0.62)],
    ["--pq-faint", css(foreground, 0.42)],
    ["--pq-border", css(foreground, dark ? 0.16 : 0.14)],
    ["--pq-hover", css(foreground, 0.09)],
    ["--pq-bg", css(surface)],
    ["--pq-field", css(background)],
    ["--pq-primary-fg", css(background)],
    ["--pq-danger", dark ? "#f87171" : "#dc2626"],
    ["--pq-shadow", dark ? "0 12px 32px rgba(0, 0, 0, 0.5)" : "0 12px 32px rgba(0, 0, 0, 0.16)"],
    ["--pq-font", style.fontFamily || "system-ui, sans-serif"],
  ];
  for (const [name, value] of tokens) host.style.setProperty(name, value);
}

// ---------------------------------------------------------------------------
// The bar and the reply card

const ICON = {
  quote:
    '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  side: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
} as const;

function svg(paths: string): string {
  return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; }
.panel {
  font-family: var(--pq-font);
  font-size: 13px;
  line-height: 18px;
  color: var(--pq-fg);
  background: var(--pq-bg);
  border: 1px solid var(--pq-border);
  border-radius: 10px;
  box-shadow: var(--pq-shadow);
  user-select: none;
  -webkit-user-select: none;
}
.bar { display: flex; align-items: center; gap: 2px; padding: 3px; }
.card { display: none; flex-direction: column; gap: 8px; padding: 10px; width: min(440px, calc(100vw - 16px)); }
.panel[data-mode="card"] .bar { display: none; }
.panel[data-mode="card"] .card { display: flex; }
button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  margin: 0;
  padding: 5px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
button:hover:not(:disabled) { background: var(--pq-hover); }
button:disabled { opacity: 0.4; cursor: default; }
button[hidden] { display: none; }
.target {
  max-width: 180px;
  padding: 0 6px 0 4px;
  color: var(--pq-faint);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.target[hidden] { display: none; }
.icon-only { padding: 5px 7px; }
.divider { width: 1px; align-self: stretch; margin: 4px 2px; background: var(--pq-border); }
.quote {
  max-height: 54px;
  overflow: hidden;
  padding-left: 9px;
  border-left: 2px solid var(--pq-border);
  color: var(--pq-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}
.footer { display: flex; align-items: center; gap: 6px; }
.hint { flex: 1 1 auto; min-width: 0; color: var(--pq-faint); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.error { flex: 1 1 auto; min-width: 0; color: var(--pq-danger); font-size: 12px; overflow-wrap: anywhere; }
.error:empty { display: none; }
.error:not(:empty) + .hint { display: none; }
.primary { background: var(--pq-fg); color: var(--pq-primary-fg); }
.primary:hover:not(:disabled) { background: var(--pq-fg); opacity: 0.88; }
`;

const MARKUP = `
<style>${STYLE}</style>
<div class="panel" data-mode="bar">
  <div class="bar" role="toolbar">
    <button data-action="quote">${svg(ICON.quote)}</button>
    <button data-action="reply">${svg(ICON.reply)}</button>
    <button data-action="side">${svg(ICON.side)}</button>
    <span class="target" hidden></span>
    <span class="divider"></span>
    <button data-action="copy" class="icon-only">${svg(ICON.copy)}</button>
  </div>
  <div class="card">
    <div class="quote"></div>
    <slot name="input"></slot>
    <div class="footer">
      <span class="error" role="alert"></span>
      <span class="hint"></span>
      <button data-action="cancel"></button>
      <button data-action="add"></button>
      <button data-action="send" class="primary"></button>
      <button data-action="ask" class="primary"></button>
    </div>
  </div>
</div>
`;

type Mode = "hidden" | "bar" | "reply" | "side";

// ---------------------------------------------------------------------------
// The toast: progress and errors of work that outlives the card

const TOAST_STYLE = `
:host { all: initial; }
.toast {
  box-sizing: border-box;
  max-width: min(420px, calc(100vw - 32px));
  padding: 8px 12px;
  font-family: var(--pq-font);
  font-size: 13px;
  line-height: 18px;
  color: var(--pq-fg);
  background: var(--pq-bg);
  border: 1px solid var(--pq-border);
  border-radius: 10px;
  box-shadow: var(--pq-shadow);
  overflow-wrap: anywhere;
  cursor: default;
}
.toast[data-kind="error"] { color: var(--pq-danger); cursor: pointer; }
`;

const TOAST_ERROR_MS = 8000;

interface Toast {
  /** `anchor` supplies the colors; null keeps the last ones. */
  show(text: string, kind: "progress" | "error", anchor: DomElement | null): void;
  hide(): void;
  remove(): void;
}

function createToast(): Toast {
  const host = document.createElement("div");
  host.setAttribute("data-paseo-quote-toast", "");
  for (const [property, value] of [
    ["position", "fixed"],
    ["right", "16px"],
    ["bottom", "16px"],
    ["z-index", "2147483000"],
    ["display", "none"],
    ["margin", "0"],
    ["padding", "0"],
  ] as const) {
    host.style.setProperty(property, value, "important");
  }
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${TOAST_STYLE}</style><div class="toast" role="status"></div>`;
  const body = shadow.querySelector(".toast")!;
  document.body.appendChild(host);

  let timer = 0;
  const hide = () => {
    window.clearTimeout(timer);
    host.style.setProperty("display", "none", "important");
  };
  const onClick: DomListener = () => {
    if (body.getAttribute("data-kind") === "error") hide();
  };
  body.addEventListener("click", onClick);
  return {
    show(text, kind, anchor) {
      window.clearTimeout(timer);
      if (anchor) applyPalette(host, anchor);
      body.textContent = text;
      body.setAttribute("data-kind", kind);
      body.setAttribute("role", kind === "error" ? "alert" : "status");
      host.style.setProperty("display", "block", "important");
      if (kind === "error") timer = window.setTimeout(hide, TOAST_ERROR_MS);
    },
    hide,
    remove() {
      window.clearTimeout(timer);
      body.removeEventListener("click", onClick);
      host.remove();
    },
  };
}

const OPEN_RETRY_MS = 250;
const OPEN_DEADLINE_MS = 30_000;

/**
 * Opens the side chat panel once the app knows the new agent. The host refuses
 * a panel for an agent its state has not received yet, which is the usual case
 * right after creation.
 */
function openSideChatPanel(owner: PluginClientContext, side: SideChat): Promise<boolean> {
  const deadline = Date.now() + OPEN_DEADLINE_MS;
  return new Promise((resolve) => {
    const attempt = () => {
      try {
        owner.openPanel("side-chat", {
          workspaceId: side.workspaceId,
          agentId: side.agentId,
          location: "explorer",
        });
        resolve(true);
      } catch {
        if (Date.now() >= deadline) resolve(false);
        else window.setTimeout(attempt, OPEN_RETRY_MS);
      }
    };
    attempt();
  });
}

const GAP = 8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/*
 * Paseo evaluates this bundle once per installation, and the plugin is installed
 * per daemon. With several daemons every installation would add its own bar, the
 * topmost one would take every click, and Reply and Side chat would go to its
 * daemon even when another daemon owns the agent (`Agent not found`). So all
 * installations share one registry on the page: one bar, and every action that
 * talks to a daemon goes to the installation whose daemon owns the agent.
 */
interface QuoteRegistry {
  readonly clients: PluginClientContext[];
  readonly owners: Map<string, PluginClientContext>;
  dispose: (() => void) | null;
  /** The agent whose chat or tab the user last pressed or focused. */
  lastAgent: string | null;
}

const REGISTRY_KEY = "__paseoQuoteV1";
const PROBE_TIMEOUT_MS = 15_000;

function registry(): QuoteRegistry {
  const scope = globalThis as unknown as Record<string, QuoteRegistry | undefined>;
  return (scope[REGISTRY_KEY] ??= {
    clients: [],
    owners: new Map(),
    dispose: null,
    lastAgent: null,
  });
}

/** The composer of `agentId`, from the installation whose host knows the agent. */
function composerOf(state: QuoteRegistry, agentId: string): PluginComposer | null {
  const cached = state.owners.get(agentId);
  const ordered = cached ? [cached, ...state.clients.filter((c) => c !== cached)] : state.clients;
  for (const candidate of ordered) {
    if (!state.clients.includes(candidate)) continue;
    const [composer] = candidate.composers({ agentId });
    if (composer) {
      state.owners.set(agentId, candidate);
      return composer;
    }
  }
  return null;
}

/**
 * Appends `snippet` to the agent's message box through the composer API and
 * puts the cursor after it; Paseo opens the agent's tab when it is not on screen.
 */
async function appendThroughApi(
  state: QuoteRegistry,
  agentId: string,
  snippet: string,
): Promise<boolean> {
  const composer = composerOf(state, agentId);
  if (!composer) return false;
  const next = composer.prompt + joinParagraph(composer.prompt, snippet);
  composer.setPrompt(next);
  try {
    await composer.focus({ selection: { start: next.length, end: next.length } });
  } catch {
    // The text is in the message box either way.
  }
  return true;
}

/** The first daemon that resolves the agent; `null` when none does. */
function probeOwner(
  clients: readonly PluginClientContext[],
  agentId: string,
): Promise<PluginClientContext | null> {
  return new Promise((resolve) => {
    let left = clients.length;
    if (left === 0) resolve(null);
    // An unreachable daemon must not keep the card busy forever.
    window.setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
    for (const candidate of clients) {
      candidate.paseo.agents
        .ref(agentId)
        .refresh()
        .then(
          (result) => {
            if (result?.agent) resolve(candidate);
          },
          () => {
            // A daemon that cannot resolve the agent does not own it.
          },
        )
        .finally(() => {
          if (--left === 0) resolve(null);
        });
    }
  });
}

/** The installation whose daemon owns `agentId`. */
async function findOwner(
  state: QuoteRegistry,
  agentId: string,
  notFound: string,
): Promise<PluginClientContext> {
  const { clients, owners } = state;
  if (clients.length === 1) return clients[0]!;
  const cached = owners.get(agentId);
  if (cached && clients.includes(cached)) return cached;
  if (composerOf(state, agentId)) return owners.get(agentId)!;
  const owner = await probeOwner([...clients], agentId);
  if (!owner) throw new Error(notFound);
  owners.set(agentId, owner);
  return owner;
}

/** Installs the selection bar. Returns cleanup; a no-op off the web. */
export function installSelectionBar(client: PluginClientContext): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};

  const state = registry();
  state.clients.push(client);
  state.dispose ??= createSelectionBar(state);

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const index = state.clients.indexOf(client);
    if (index >= 0) state.clients.splice(index, 1);
    for (const [agentId, owner] of state.owners) {
      if (owner === client) state.owners.delete(agentId);
    }
    if (state.clients.length === 0) {
      state.dispose?.();
      state.dispose = null;
    }
  };
}

/** The one bar on the page, shared by every installation in `state`. */
function createSelectionBar(state: QuoteRegistry): () => void {
  const host = document.createElement("div");
  host.setAttribute("data-paseo-quote", "");
  for (const [property, value] of [
    ["position", "fixed"],
    ["top", "0"],
    ["left", "0"],
    ["z-index", "2147483000"],
    ["display", "none"],
    ["margin", "0"],
    ["padding", "0"],
  ] as const) {
    host.style.setProperty(property, value, "important");
  }
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = MARKUP;
  const panel = shadow.querySelector(".panel")!;
  const quotePreview = shadow.querySelector(".quote")!;
  const hint = shadow.querySelector(".hint")!;
  const error = shadow.querySelector(".error")!;
  const button = (action: string) =>
    shadow.querySelector(`[data-action="${action}"]`) as DomButton;

  const t = (
    key: Parameters<typeof messages.message>[0],
    args?: Record<string, string>,
  ): string =>
    (state.clients[0]!.i18n.t as (
      resource: typeof messages,
      key: Parameters<typeof messages.message>[0],
      args?: Record<string, string>,
    ) => string)(messages, key, args);

  /** The selection with its caption, in the app language. */
  const sourceOf = (current: Snapshot): QuoteSource => {
    const origin = current.origin;
    if (!origin) return current.source;
    const caption =
      origin.kind === "file"
        ? origin.name
          ? t("quoteFromFile", { name: origin.name })
          : null
        : origin.name
          ? t("quoteFromTerminal", { name: origin.name })
          : t("quoteFromTerminalUnnamed");
    return { ...current.source, caption };
  };

  const setButton = (action: string, icon: keyof typeof ICON, label: string, title?: string) => {
    const target = button(action);
    target.innerHTML = `${svg(ICON[icon])}${escapeHtml(label)}`;
    if (title !== undefined) target.setAttribute("title", title);
    else target.removeAttribute("title");
  };

  const renderTexts = () => {
    shadow.querySelector(".bar")?.setAttribute("aria-label", t("ariaSelection"));
    setButton("quote", "quote", t("quote"), t("quoteTitle"));
    setButton("reply", "reply", t("reply"), t("replyTitle"));
    setButton("side", "side", t("sideChat"), t("sideChatTitle"));
    button("copy").setAttribute("title", t("copy"));
    button("cancel").textContent = t("cancel");
    button("add").textContent = t("addToChat");
    button("send").textContent = t("send");
    button("ask").textContent = t("ask");
  };

  renderTexts();

  const field = document.createElement("textarea");
  field.setAttribute("slot", "input");
  field.setAttribute("spellcheck", "true");
  field.rows = 3;
  for (const [property, value] of [
    ["all", "unset"],
    ["display", "block"],
    ["box-sizing", "border-box"],
    ["width", "100%"],
    ["min-height", "62px"],
    ["max-height", "220px"],
    ["padding", "8px 10px"],
    ["border", "1px solid var(--pq-border)"],
    ["border-radius", "8px"],
    ["background", "var(--pq-field)"],
    ["color", "var(--pq-fg)"],
    ["font-family", "var(--pq-font)"],
    ["font-size", "13px"],
    ["line-height", "19px"],
    ["white-space", "pre-wrap"],
    ["overflow-wrap", "anywhere"],
    ["overflow-y", "auto"],
    ["resize", "vertical"],
    ["user-select", "text"],
    ["-webkit-user-select", "text"],
    ["cursor", "text"],
  ] as const) {
    field.style.setProperty(property, value, "important");
  }
  host.appendChild(field);
  document.body.appendChild(host);
  const toast = createToast();

  let mode: Mode = "hidden";
  let snapshot: Snapshot | null = null;
  let busy = false;
  let pending = 0;
  let flashTimer = 0;
  /** The chat or file panel a touch started in; touch selection there may finish late. */
  let touchSurface: DomElement | null = null;
  const targetLabel = shadow.querySelector(".target")!;

  const setError = (message: string) => {
    error.textContent = message;
  };

  const place = (anchor: DomRect, prefer: "above" | "below") => {
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const left = clamp(anchor.left + anchor.width / 2 - width / 2, GAP, window.innerWidth - width - GAP);
    const above = anchor.top - height - GAP;
    const below = anchor.bottom + GAP;
    const fitsAbove = above >= GAP;
    const fitsBelow = below + height <= window.innerHeight - GAP;
    const top =
      prefer === "above"
        ? fitsAbove || !fitsBelow
          ? above
          : below
        : fitsBelow || !fitsAbove
          ? below
          : above;
    host.style.setProperty("left", `${Math.round(left)}px`, "important");
    host.style.setProperty(
      "top",
      `${Math.round(clamp(top, GAP, window.innerHeight - height - GAP))}px`,
      "important",
    );
  };

  const setBusy = (value: boolean) => {
    busy = value;
    field.readOnly = value;
    for (const action of ["add", "send", "ask", "cancel"]) {
      button(action).disabled = value;
    }
  };

  const hide = () => {
    window.clearTimeout(flashTimer);
    mode = "hidden";
    snapshot = null;
    setBusy(false);
    field.value = "";
    setError("");
    panel.setAttribute("data-mode", "bar");
    host.style.setProperty("display", "none", "important");
  };

  const showBar = (next: Snapshot) => {
    snapshot = next;
    mode = "bar";
    panel.setAttribute("data-mode", "bar");
    renderTexts();
    button("quote").disabled = !next.insertable;
    button("reply").disabled = !next.insertable && !next.agentId;
    button("side").disabled = !next.agentId;
    // Outside a chat the destination is a guess, so name it.
    const label = next.surface === "chat" ? null : next.targetLabel;
    targetLabel.textContent = label ? `→ ${label}` : "";
    targetLabel.hidden = !label;
    if (label) targetLabel.setAttribute("title", label);
    else targetLabel.removeAttribute("title");
    button("copy").innerHTML = svg(ICON.copy);
    applyPalette(host, next.anchor);
    host.style.setProperty("display", "block", "important");
    place(next.first, "above");
  };

  const openCard = (kind: "reply" | "side") => {
    if (!snapshot) return;
    mode = kind;
    panel.setAttribute("data-mode", "card");
    quotePreview.textContent = snapshot.preview;
    setError("");
    field.value = "";
    const canSend = Boolean(snapshot.agentId);
    const canAdd = snapshot.insertable;
    button("add").hidden = kind !== "reply" || !canAdd;
    button("send").hidden = kind !== "reply" || !canSend;
    button("ask").hidden = kind !== "side";
    if (kind === "reply") {
      field.placeholder = t("replyPlaceholder");
      hint.textContent =
        canSend && canAdd
          ? t("hintSendAndAdd", { mod: modKey() })
          : canSend
            ? t("hintSend")
            : t("hintAdd");
    } else {
      field.placeholder = t("sidePlaceholder");
      hint.textContent = t("hintAsk");
    }
    if (snapshot.surface !== "chat" && snapshot.targetLabel) {
      hint.textContent = `→ ${snapshot.targetLabel} · ${hint.textContent}`;
    }
    place(snapshot.last, "below");
    field.focus({ preventScroll: true });
  };

  /** Appends to the chat's own message box, or through the API outside a chat. */
  const insert = async (current: Snapshot, snippet: string): Promise<boolean> => {
    if (current.composer) return appendToComposer(current.composer, snippet);
    if (!current.insertable || !current.agentId) return false;
    return appendThroughApi(state, current.agentId, snippet);
  };

  const quote = () => {
    const current = snapshot;
    if (!current?.insertable || busy) return;
    busy = true;
    void insert(current, `${formatQuote(sourceOf(current))}\n\n`).then(
      (landed) => {
        busy = false;
        if (landed && snapshot === current) hide();
      },
      () => {
        busy = false;
      },
    );
  };

  const copy = () => {
    if (!snapshot) return;
    const target = button("copy");
    void copyText(snapshot.source.text.trim()).then(() => {
      target.innerHTML = svg(ICON.check);
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(hide, 700);
    });
  };

  const addReply = () => {
    const current = snapshot;
    if (!current?.insertable || busy) return;
    const text = formatReply(sourceOf(current), field.value);
    void run(async () => {
      if (!(await insert(current, text))) throw new Error(t("errorMessageBox"));
    });
  };

  /** Runs `work`, then closes; a returned note stays on screen for a moment first. */
  const run = async (work: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const note = await work();
      if (!note) {
        hide();
        return;
      }
      hint.textContent = note;
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(hide, 1400);
    } catch (cause) {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : String(cause));
      field.focus({ preventScroll: true });
    }
  };

  const send = () => {
    const current = snapshot;
    if (!current?.agentId || !field.value.trim()) return;
    const agentId = current.agentId;
    const text = formatReply(sourceOf(current), field.value);
    void run(async () => {
      const owner = await findOwner(state, agentId, t("agentNotFound"));
      const outcome = await sendReply(owner, agentId, text, readSendBehavior());
      return outcome === "queued" ? t("queuedNote") : undefined;
    });
  };

  /**
   * Starting an agent takes seconds, so the card closes at once and a toast
   * tracks the start. The panel opens as soon as the agent exists, before its
   * first prompt has started.
   */
  const askSide = () => {
    const current = snapshot;
    if (!current?.agentId || !field.value.trim() || busy) return;
    const agentId = current.agentId;
    const question = field.value;
    const quoted = formatQuote(sourceOf(current));
    toast.show(t("startingSideChat"), "progress", current.anchor);
    hide();
    void (async () => {
      try {
        const owner = await findOwner(state, agentId, t("agentNotFound"));
        let opening: Promise<boolean> | null = null;
        const open = (side: SideChat) => {
          opening ??= openSideChatPanel(owner, side).then((opened) => {
            if (opened) toast.hide();
            return opened;
          });
          return opening;
        };
        const side = await startSideChat(owner, { agentId, quote: quoted, question }, (ready) => {
          void open(ready);
        });
        if (!(await open(side))) throw new Error(t("sideChatNotShown"));
      } catch (cause) {
        toast.show(cause instanceof Error ? cause.message : String(cause), "error", null);
      }
    })();
  };

  const actions: Record<string, () => void> = {
    quote,
    reply: () => openCard("reply"),
    side: () => openCard("side"),
    copy,
    cancel: hide,
    add: addReply,
    send,
    ask: askSide,
  };

  // A press inside the panel must not move the caret, or the page selection is
  // gone by the time the click lands. The slotted field is exempt: it needs focus.
  const onPanelPointerDown: DomListener = (event) => {
    if (event.target !== field) event.preventDefault();
  };
  const onPanelClick: DomListener = (event) => {
    const target = elementOf(event.target)?.closest("button[data-action]") as DomButton | null;
    const action = target?.getAttribute("data-action");
    if (action && !target!.disabled) actions[action]?.();
  };
  // On the panel, inside the shadow tree: a listener on the host would only ever
  // see the host as the target.
  panel.addEventListener("mousedown", onPanelPointerDown);
  panel.addEventListener("click", onPanelClick);

  const onFieldKeyDown: DomListener = (raw) => {
    const event = raw as DomKeyboardEvent;
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      hide();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Enter is the highlighted action, Send; the modifier defers into the composer.
    const defer = event.ctrlKey || event.metaKey;
    if (mode === "side") {
      askSide();
    } else if (snapshot?.agentId && (!defer || !snapshot.insertable)) {
      send();
    } else {
      addReply();
    }
  };
  field.addEventListener("keydown", onFieldKeyDown);

  const canInsertInto = (agentId: string) => Boolean(composerOf(state, agentId));

  let pendingPointer: Pointer | null = null;
  const sync = () => {
    pending = 0;
    const pointer = pendingPointer;
    pendingPointer = null;
    if (mode === "reply" || mode === "side") return;
    const next = readSnapshot(host, pointer, state.lastAgent, canInsertInto);
    if (next) {
      if (next.surface === "chat" && next.agentId) state.lastAgent = next.agentId;
      showBar(next);
    } else if (mode === "bar") hide();
  };
  const schedule = (pointer: Pointer | null = null) => {
    if (pointer) pendingPointer = pointer;
    if (pending !== 0) return;
    // xterm settles its selection on mouseup and dblclick, after pointerup.
    pending = window.setTimeout(sync, pointer ? 40 : 0);
  };

  const inside = (event: DomEvent) => event.target !== null && host.contains(event.target);

  const noteAgent = (event: DomEvent) => {
    if (inside(event)) return;
    const agentId = agentAt(elementOf(event.target));
    if (agentId) state.lastAgent = agentId;
  };

  const onPointerDown: DomListener = (event) => {
    if (inside(event)) return;
    // Read before the press switches tabs: pressing a terminal tab remembers the agent it leaves.
    noteAgent(event);
    touchSurface =
      (event as DomPointerEvent).pointerType === "touch"
        ? surfaceRoot(elementOf(event.target))?.root ?? null
        : null;
    if (mode === "hidden") return;
    // An unsent reply survives a stray click; Escape or Cancel discards it.
    if ((mode === "reply" || mode === "side") && field.value.trim()) return;
    hide();
  };
  const onPointerUp: DomListener = (raw) => {
    if (inside(raw)) return;
    const event = raw as DomPointerEvent;
    const inTerminal = Boolean(elementOf(event.target)?.closest(TERMINAL));
    schedule(inTerminal ? { x: event.clientX, y: event.clientY, target: event.target } : null);
  };
  const onKeyDown: DomListener = (event) => {
    // Typing into a terminal clears its selection without telling the DOM.
    if (mode === "bar" && snapshot?.surface === "terminal" && !inside(event)) hide();
  };
  const onKeyUp: DomListener = (raw) => {
    const event = raw as DomKeyboardEvent;
    if (event.shiftKey && !inside(event)) schedule();
  };
  const onSelectionChange: DomListener = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      // A terminal selection is not a DOM selection; focus moving into xterm collapses the DOM one.
      if (mode === "bar" && snapshot?.surface !== "terminal") hide();
      return;
    }
    // A long press or a selection handle may update the range after pointerup,
    // or after the browser cancels the pointer. Mouse selection still waits for release.
    if (
      touchSurface && selection.rangeCount === 1 &&
      surfaceRoot(elementOf(selection.getRangeAt(0).startContainer))?.root === touchSurface
    ) schedule();
  };
  const onContextMenu: DomListener = (event) => {
    if ((mode !== "hidden" && mode !== "bar") || event.defaultPrevented || inside(event)) return;
    const target = elementOf(event.target);
    const surface = surfaceRoot(target ?? null)?.root;
    if (!surface || surface !== touchSurface) return;
    const pointerType = (event as DomPointerEvent).pointerType;
    if (pointerType && pointerType !== "touch") return;
    if (target?.closest('a, button, input, textarea, [contenteditable="true"]')) return;
    const next = readSnapshot(host, null, state.lastAgent, canInsertInto);
    // Preserve the default menu if the gesture has not produced a usable selection.
    if (!next?.insertable || surfaceRoot(next.anchor)?.root !== surface) return;
    event.preventDefault();
    showBar(next);
  };
  const onViewportChange: DomListener = () => {
    if (mode !== "bar") return;
    // A terminal selection is anchored at the pointer, which a scroll leaves behind.
    if (snapshot?.surface === "terminal") hide();
    else schedule();
  };

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("focusin", noteAgent, true);
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("keyup", onKeyUp, true);
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("contextmenu", onContextMenu, true);
  window.addEventListener("scroll", onViewportChange, true);
  window.addEventListener("resize", onViewportChange);

  return () => {
    window.clearTimeout(pending);
    window.clearTimeout(flashTimer);
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("focusin", noteAgent, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("pointerup", onPointerUp, true);
    document.removeEventListener("keyup", onKeyUp, true);
    document.removeEventListener("selectionchange", onSelectionChange);
    document.removeEventListener("contextmenu", onContextMenu, true);
    window.removeEventListener("scroll", onViewportChange, true);
    window.removeEventListener("resize", onViewportChange);
    panel.removeEventListener("mousedown", onPanelPointerDown);
    panel.removeEventListener("click", onPanelClick);
    field.removeEventListener("keydown", onFieldKeyDown);
    host.remove();
    toast.remove();
  };
}

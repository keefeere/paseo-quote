# Quote for Paseo

Reply to a piece of an agent's answer instead of the whole thing. Select text in a chat, a
terminal, or a file preview and a small bar appears above it.

![The selection bar above highlighted chat text](images/01-selection-bar.png)

### Quote

Puts the selection into this chat's message box as a `> quote` and leaves the cursor under it.
Type your answer, select the next paragraph, quote again, and send everything as one message. The
quote always lands in the chat it came from, even with several tabs or split panes.

![A quote and a reply in the message box](images/02-quote.png)

### Reply

Opens a field right at the selection, like Claude's "Reply". **Enter** sends the quote and your
reply at once; **Ctrl/⌘+Enter** adds them to the message box instead. While the agent is running,
Enter follows **Settings → Default send** (interrupt, steer, or queue), as the message box does.

![The reply field with the quoted passage](images/03-reply.png)

### Side chat

Asks about the passage in a separate agent next to the main chat, so the main thread stays on
track. It uses the same provider, model, mode, and thinking level, opens in the right-hand panel,
and takes follow-ups there. **Open as tab** turns it into a regular chat tab. It is a subagent of
the main chat and is archived with it.

![A side chat in the right-hand panel](images/04-side-chat.png)

### Terminal and file previews

The bar also works on text selected in a terminal tab and in file panels (Markdown preview and the
source view). These have no chat of their own, so the bar names the agent it will use (`→ title`):

1. the agent shown in another split pane, if there is exactly one;
2. otherwise the agent you last worked with in this workspace, while its tab is still open;
3. otherwise none: Quote, Reply, and Side chat are off and only Copy is left.

Quote and Add to chat append to that agent's message box and switch to it. Terminal text is quoted
as code. HTML previews are not supported: they run in a sandboxed frame a plugin cannot read.

### Copy

Copies the selection as Markdown: lists, tables, emphasis, and code fences survive.

Quotes of assistant messages keep their Markdown. Multi-line code becomes a fenced block rather
than a quote.

## Languages

The selection bar and the side chat panel follow the app language: English and Ukrainian (`en`, `uk`), with other languages falling back to English.

## Install

Requires Paseo 0.17 or later. Enable plugins under **Settings → Plugins**, then:

```bash
paseo plugin install npm:paseo-quote
# or from GitHub
paseo plugin install github:keefeere/paseo-quote
```

Plugins are trusted code. This one runs only in the app: it reads the chat you select from and
writes into its message box. It has no daemon-side code.

## Keys

| Where        | Key                  | Effect                                        |
| ------------ | -------------------- | --------------------------------------------- |
| Reply field  | Enter                | Send the quote and reply                      |
| Reply field  | Ctrl/⌘+Enter         | Add the quote and reply to the message box    |
| Side chat    | Enter                | Ask                                           |
| Both         | Shift+Enter          | New line                                      |
| Both         | Esc                  | Cancel                                        |

Dismiss the bar by clicking elsewhere. Esc in the chat itself is Paseo's "interrupt agent".

## Limitations

- Desktop and web support the selection bar. On Android (experimental), long-press text
  in a completed assistant reply or a simple Draft card and check the overflow menu for
  Quote, Reply and Side chat. Terminal and file selections remain desktop/web only.
  iOS is unsupported. Other timeline plugins may take precedence for the same messages.
- Selections are read from the app's markup, and a terminal selection through xterm's copy
  handler. The selectors it relies on are listed at the top of `client/web.ts`; a later Paseo
  release may need an update.
- With **Default send** set to queue, a reply sent while the agent runs waits in the plugin, not in
  the message box's queue, and is lost if the app reloads first.
- A side chat is a fresh session: Paseo cannot fork a conversation. It sees the quote, the
  message it came from, and the last 8 turns of the main chat.
- The side chat panel renders Markdown simply: code blocks and quotes, no emphasis. Open it as a
  tab for the full renderer.

## Develop

```bash
npm install
npm run typecheck
paseo plugin install "$PWD"   # first time
paseo plugin reload quote
```

On the Linux AppImage, `paseo` treats an existing absolute directory argument as "open project".
Install from a local checkout with the parent-and-subpath form instead:
`paseo plugin install "$(dirname "$PWD"):$(basename "$PWD")"`.

## Android compatibility

Android uses the existing EnrichedMarkdown native view when available. No custom APK
is required. Streaming replies, complex interactive cards and app embeds stay with
the host. Only literal Draft cards are parsed, without evaluating UI code.

The JavaScript adapter in `client/markdown.js` is derived from Software Mansion’s
[Enriched Markdown as shipped in Paseo v0.22.4](https://github.com/getpaseo/paseo/tree/v0.22.4/packages/react-native-enriched-markdown)
([MIT license](client/markdown-LICENSE)). This internal view can change between releases.

## License

MIT

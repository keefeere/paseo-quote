Quote lets you respond to part of an agent's answer, a terminal's output, or a file. Select text
and a small bar appears with these actions:

- **Quote:** puts the selection into the message box as a quote.
- **Reply:** opens a field at the selection and sends the quote with your reply, or adds both to
  the message box.
- **Side chat:** asks about the passage in a separate agent next to the main chat.
- **Copy:** copies the selection as Markdown.

## Where the bar works

- **Chat:** the quote goes to that chat's message box. Quotes of assistant messages keep their
  Markdown, and multi-line code stays a fenced block.
- **Terminal:** the selection is quoted as a `console` block, captioned with the terminal's name.
- **File panels** (Markdown preview and source view): the quote is captioned with the file path,
  and code gets a fence language from the file extension.

A terminal or a file has no chat of its own, so the bar shows the agent it will use: the one agent
shown in another split pane, otherwise the agent you last worked with while its tab is open. With
no such agent, only Copy is available. Quote and Add to chat switch to that agent's message box.

## What a side chat shares

A side chat is a new child agent in the same workspace, with the same provider, model, mode and
thinking level, under the provider's normal permissions. Paseo cannot fork a conversation, so the
plugin sends the child your selected text, your question and the recent conversation from the main
chat, shortened to a size budget. The child is told not to change files or run state-changing
commands unless you ask it to. The panel opens once the provider has started the agent, which can
take several seconds; a notice shows the progress meanwhile.

## Limits

- Desktop and web support the selection bar. On Android (experimental), long-press text
  in a completed assistant reply or a simple Draft card and check the overflow menu for
  Quote, Reply and Side chat. Terminal and file selections remain desktop/web only.
  iOS is unsupported. Other timeline plugins may take precedence for the same messages.
- The plugin reads selections from the app's markup and terminal selections through the terminal's
  copy handler. A later Paseo release can break it.
- HTML previews are not supported: they run in a sandboxed frame a plugin cannot read.
- With **Default send** set to queue, a reply sent while the agent runs waits inside the plugin and
  is lost if the app reloads first.

Requires Paseo 0.17 or later. The plugin runs only in the app and has no daemon code. The interface
is in English and Ukrainian.

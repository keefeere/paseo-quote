// Accept only literal draft cards. Leave interactive or computed specs to GenUI.
const literal = /"(?:[^"\\\r\n]|\\.)*"/.source;
const spec = new RegExp(
  String.raw`^\s*Card\s*\(\s*(${literal})\s*,\s*\[\s*Draft\s*\(\s*(${literal})(?:\s*,\s*(?:title\s*:\s*)?(${literal}))?\s*\)\s*,?\s*\]\s*\)\s*$`
);
export function draftParts(text: string) {
  if (!text.includes("Draft")) return;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const parts: { text: string; header?: string; label?: string }[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*(?:```|~~~)/.test(lines[i]!)) continue;
    if (!/^\s*```ui\s*$/.test(lines[i]!)) return;
    const before = lines.slice(start, i).join("\n").trim();
    if (before) parts.push({ text: before });
    const first = ++i;
    while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) i++;
    if (i === lines.length) return;
    const m = spec.exec(lines.slice(first, i).join("\n"));
    if (!m) return;
    try {
      parts.push({
        header: JSON.parse(m[1]!),
        text: JSON.parse(m[2]!),
        label: m[3] ? JSON.parse(m[3]) : "Draft",
      });
    } catch {
      return;
    }
    start = i + 1;
  }
  if (!start) return;
  const after = lines.slice(start).join("\n").trim();
  if (after) parts.push({ text: after });
  return parts;
}

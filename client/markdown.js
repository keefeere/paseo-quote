// packages/react-native-enriched-markdown/src/native/EnrichedMarkdownText.tsx
import { useMemo, useCallback, useRef, useEffect } from "react";

// host:EnrichedMarkdownText
var EnrichedMarkdownText_default = "EnrichedMarkdownText";

// host:EnrichedMarkdown
var EnrichedMarkdown_default = "EnrichedMarkdown";

// packages/react-native-enriched-markdown/src/utils/regexParser.ts
var DISABLED_REGEX = {
  pattern: "",
  caseInsensitive: false,
  dotAll: false,
  isDisabled: true,
  isDefault: false
};
var DEFAULT_REGEX = {
  pattern: "",
  caseInsensitive: false,
  dotAll: false,
  isDisabled: false,
  isDefault: true
};
var toNativeRegexConfig = (regex) => {
  if (regex === null) {
    return DISABLED_REGEX;
  }
  if (regex === void 0) {
    return DEFAULT_REGEX;
  }
  const source = regex.source;
  const hasLookbehind = source.includes("(?<=") || source.includes("(?<!");
  if (hasLookbehind) {
    const lookbehindContent = source.match(/\(\?<[=!](.*?)\)/)?.[1] || "";
    if (/[*+{]/.test(lookbehindContent)) {
      if (false) {
        console.error(
          "Variable-width lookbehinds are not supported. Using default link regex."
        );
      }
      return DEFAULT_REGEX;
    }
  }
  return {
    pattern: source,
    caseInsensitive: regex.ignoreCase,
    dotAll: regex.dotAll,
    isDisabled: false,
    isDefault: false
  };
};
var toNativeTextLinkRegexConfig = (regex) => {
  const config = toNativeRegexConfig(regex ?? null);
  return config.isDefault ? DISABLED_REGEX : config;
};
var toNativeLinkRecognition = (config) => ({
  text: toNativeTextLinkRegexConfig(config?.text),
  inlineCode: toNativeTextLinkRegexConfig(config?.inlineCode)
});
var isNativeRegexEqual = (previous, next) => previous.pattern === next.pattern && previous.caseInsensitive === next.caseInsensitive && previous.dotAll === next.dotAll && previous.isDisabled === next.isDisabled && previous.isDefault === next.isDefault;
var isLinkRecognitionEqual = (previous, next) => previous !== void 0 && isNativeRegexEqual(previous.text, next.text) && isNativeRegexEqual(previous.inlineCode, next.inlineCode);

// packages/react-native-enriched-markdown/src/normalizeMarkdownStyle.ts
import { Platform as Platform2 } from "react-native";

// packages/react-native-enriched-markdown/src/styleUtils.ts
import { Platform, processColor } from "react-native";
var normalizeColor = (color) => {
  if (!color) return void 0;
  if (Platform.OS === "web") return color;
  const processed = processColor(color);
  if (processed === null || processed === void 0) {
    if (false) {
      console.warn(
        `[MarkdownStyle] Ignoring invalid color value "${color}"; falling back to the default.`
      );
    }
    return void 0;
  }
  return processed;
};
function mergeSubStyle(defaultStyle, userStyle) {
  if (!userStyle) return defaultStyle;
  const result = { ...defaultStyle, ...userStyle };
  for (const key in result) {
    const defaultValue = defaultStyle[key];
    const userValue = userStyle[key];
    if (typeof defaultValue === "object" && defaultValue !== null && !Array.isArray(defaultValue) && typeof userValue === "object" && userValue !== null && !Array.isArray(userValue)) {
      result[key] = {
        ...defaultValue,
        ...userValue
      };
    }
    if (key.toLowerCase().includes("color")) {
      const value = result[key];
      if (typeof value === "string") {
        result[key] = normalizeColor(value) ?? defaultValue;
      } else if (value === void 0 || value === null) {
        result[key] = defaultValue;
      }
    }
  }
  return result;
}
function isSubStyleEqual(a, b) {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    const valueA = a[key];
    const valueB = b[key];
    if (valueA === valueB) continue;
    if (typeof valueA === "object" && valueA !== null && typeof valueB === "object" && valueB !== null && isSubStyleEqual(
      valueA,
      valueB
    )) {
      continue;
    }
    return false;
  }
  return true;
}
function isStyleEqual(a, b, referenceKeys) {
  for (const key of referenceKeys) {
    const subA = a[key];
    const subB = b[key];
    if (subA === subB) continue;
    if (!subA || !subB) return false;
    if (!isSubStyleEqual(
      subA,
      subB
    )) {
      return false;
    }
  }
  return true;
}

// packages/react-native-enriched-markdown/src/linkVariantUtils.ts
var UNSAFE_LOOKBEHIND_RE = /\(\?<[=!]/;
function warnAboutUnsafePattern(owner, pattern) {
  if (UNSAFE_LOOKBEHIND_RE.test(pattern)) {
    console.warn(
      `${owner} pattern "${pattern}" contains a lookbehind assertion (?<= or ?<!). Lookbehinds are not supported by NSRegularExpression on iOS and will never match. Use a lookahead or restructure the pattern to avoid them.`
    );
  }
}
function normalizeLinkPatternEntries(entries, owner) {
  return Object.entries(entries ?? {}).sort(([a], [b]) => b.length - a.length).filter(([pattern]) => {
    try {
      RegExp(pattern);
    } catch {
      if (false) {
        console.warn(
          `${owner} pattern "${pattern}" is not a valid regex and will be ignored.`
        );
      }
      return false;
    }
    if (false) {
      warnAboutUnsafePattern(owner, pattern);
    }
    return true;
  });
}
function normalizeLinkVariantEntries(linkVariants) {
  return normalizeLinkPatternEntries(
    linkVariants,
    "[MarkdownStyle] linkVariants"
  );
}
function normalizeLinkPillStyle(style) {
  const hasConfig = typeof style.pill === "object" && style.pill !== null;
  const config = typeof style.pill === "object" && style.pill !== null ? style.pill : {};
  const dimension = (value, fallback) => value === void 0 || !Number.isFinite(value) ? fallback : Math.max(0, value);
  return {
    enabled: style.pill === true || hasConfig,
    borderColor: config.borderColor ?? "transparent",
    label: config.label ?? "",
    iconUri: config.iconUri ?? "",
    iconTintColor: config.iconTintColor,
    borderRadius: dimension(config.borderRadius, 8),
    paddingHorizontal: dimension(config.paddingHorizontal, 6),
    paddingVertical: dimension(config.paddingVertical, 2),
    lineHeight: dimension(config.lineHeight, 0),
    borderWidth: dimension(config.borderWidth, 0),
    maxWidth: dimension(config.maxWidth, 0)
  };
}
function normalizeLinkPillContent(content) {
  if (!content) return void 0;
  return Object.entries(content).map(([url, { label, iconUri, iconTintColor }]) => ({
    url,
    label: label ?? "",
    iconUri: iconUri ?? "",
    iconTintColor: normalizeColor(iconTintColor)
  })).sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
}
function isLinkPillContentEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index];
    return entry.url === other.url && entry.label === other.label && entry.iconUri === other.iconUri && entry.iconTintColor === other.iconTintColor;
  });
}

// packages/react-native-enriched-markdown/src/admonitionDefaults.ts
var ADMONITION_TYPES = [
  "note",
  "tip",
  "important",
  "warning",
  "caution"
];
var ADMONITION_COLOR_DEFAULTS = {
  note: "#0969DA",
  tip: "#1A7F37",
  important: "#8250DF",
  warning: "#9A6700",
  caution: "#CF222E"
};
function resolveAdmonitionColors(user) {
  const transparent = normalizeColor("transparent");
  const result = {};
  for (const type of ADMONITION_TYPES) {
    const override = user?.[type];
    result[type] = {
      color: (override?.color ? normalizeColor(override.color) : void 0) ?? normalizeColor(ADMONITION_COLOR_DEFAULTS[type]),
      backgroundColor: override?.backgroundColor ? normalizeColor(override.backgroundColor) ?? transparent : transparent
    };
  }
  return result;
}

// packages/react-native-enriched-markdown/src/headingDefaults.ts
var DEFAULT_HEADING_FONT_WEIGHT = "bold";
var HEADING_DEFAULTS = {
  h1: { fontSize: 30, color: "#111827" },
  h2: { fontSize: 24, color: "#111827" },
  h3: { fontSize: 20, color: "#111827" },
  h4: { fontSize: 18, color: "#111827" },
  h5: { fontSize: 16, color: "#374151" },
  h6: { fontSize: 14, color: "#4B5563" }
};

// packages/react-native-enriched-markdown/src/normalizeMarkdownStyle.ts
var getSystemFont = () => Platform2.select({
  ios: "System",
  android: "sans-serif",
  web: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  default: "sans-serif"
});
var getMonospaceFont = () => Platform2.select({
  ios: "Menlo",
  android: "monospace",
  web: 'ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace',
  default: "monospace"
});
var defaultTextColor = normalizeColor("#1F2937");
var codeBlockTextColor = normalizeColor("#F3F4F6");
var DEFAULT_CODE_BLOCK_SYNTAX_COLORS = {
  keyword: normalizeColor("#FF7B72"),
  operatorColor: codeBlockTextColor,
  punctuation: codeBlockTextColor,
  string: normalizeColor("#A5D6FF"),
  number: normalizeColor("#79C0FF"),
  constant: normalizeColor("#79C0FF"),
  comment: normalizeColor("#8B949E"),
  function: normalizeColor("#D2A8FF"),
  type: normalizeColor("#FFA657"),
  variable: codeBlockTextColor,
  property: normalizeColor("#79C0FF"),
  tag: normalizeColor("#7EE787"),
  attribute: normalizeColor("#79C0FF"),
  embedded: codeBlockTextColor
};
var INHERIT_SYNTAX_TOKENS = /* @__PURE__ */ new Set([
  "operatorColor",
  "punctuation",
  "variable",
  "embedded"
]);
var PUBLIC_SYNTAX_TOKEN_KEYS = {
  operatorColor: "operator"
};
var baseHeader = {
  fontFamily: getSystemFont(),
  fontWeight: DEFAULT_HEADING_FONT_WEIGHT,
  marginTop: 0,
  marginBottom: 8,
  textAlign: "auto"
};
var DEFAULT_NORMALIZED_STYLE = Object.freeze({
  paragraph: {
    fontSize: 16,
    fontFamily: getSystemFont(),
    fontWeight: "",
    color: defaultTextColor,
    lineHeight: Platform2.select({ ios: 24, android: 26, default: 26 }),
    marginTop: 0,
    marginBottom: 16,
    textAlign: "auto"
  },
  h1: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h1.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h1.color),
    lineHeight: Platform2.select({ ios: 36, android: 38, default: 38 })
  },
  h2: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h2.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h2.color),
    lineHeight: Platform2.select({ ios: 30, android: 32, default: 32 })
  },
  h3: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h3.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h3.color),
    lineHeight: Platform2.select({ ios: 26, android: 28, default: 28 })
  },
  h4: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h4.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h4.color),
    lineHeight: Platform2.select({ ios: 24, android: 26, default: 26 })
  },
  h5: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h5.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h5.color),
    lineHeight: Platform2.select({ ios: 22, android: 24, default: 24 })
  },
  h6: {
    ...baseHeader,
    fontSize: HEADING_DEFAULTS.h6.fontSize,
    color: normalizeColor(HEADING_DEFAULTS.h6.color),
    lineHeight: Platform2.select({ ios: 20, android: 22, default: 22 })
  },
  blockquote: {
    fontSize: 16,
    fontFamily: getSystemFont(),
    fontWeight: "",
    color: normalizeColor("#4B5563"),
    lineHeight: Platform2.select({ ios: 24, android: 26, default: 26 }),
    marginTop: 0,
    marginBottom: 16,
    borderColor: normalizeColor("#D1D5DB"),
    borderWidth: 3,
    gapWidth: 16,
    backgroundColor: normalizeColor("#F9FAFB"),
    borderRadius: 0,
    padding: 0,
    admonitions: resolveAdmonitionColors(void 0)
  },
  list: {
    fontSize: 16,
    fontFamily: getSystemFont(),
    fontWeight: "",
    color: defaultTextColor,
    lineHeight: Platform2.select({ ios: 22, android: 26, default: 26 }),
    marginTop: 0,
    marginBottom: 16,
    bulletColor: normalizeColor("#6B7280"),
    bulletSize: 6,
    markerMinWidth: 0,
    markerColor: normalizeColor("#6B7280"),
    markerFontWeight: "500",
    gapWidth: 12,
    marginLeft: 24,
    itemSpacing: 0
  },
  codeBlock: {
    fontSize: 14,
    fontFamily: getMonospaceFont(),
    fontWeight: "",
    color: codeBlockTextColor,
    lineHeight: Platform2.select({ ios: 20, android: 22, default: 22 }),
    marginTop: 0,
    marginBottom: 16,
    backgroundColor: normalizeColor("#1F2937"),
    borderColor: normalizeColor("#374151"),
    borderRadius: 8,
    borderWidth: 1,
    padding: 16,
    syntaxColors: { ...DEFAULT_CODE_BLOCK_SYNTAX_COLORS }
  },
  link: {
    fontFamily: "",
    color: normalizeColor("#2563EB"),
    underline: true,
    backgroundColor: normalizeColor("transparent")
  },
  linkVariants: [],
  strong: { fontFamily: "", fontWeight: "bold", color: void 0 },
  em: {
    fontFamily: "",
    fontStyle: "italic",
    color: void 0
  },
  strikethrough: { color: normalizeColor("#9CA3AF") },
  underline: { color: defaultTextColor },
  code: {
    // Native uses '' (inherit); web needs an explicit monospace stack so inline
    // code doesn't fall back to the browser's default proportional font.
    fontFamily: Platform2.select({ web: getMonospaceFont(), default: "" }),
    fontSize: 0,
    fontScale: 1,
    color: normalizeColor("#E01E5A"),
    backgroundColor: normalizeColor("#FDF2F4"),
    borderColor: normalizeColor("#F8D7DA")
  },
  image: {
    height: 200,
    maxHeight: 0,
    aspectRatio: 0,
    resizeMode: "",
    borderRadius: 8,
    marginTop: 0,
    marginBottom: 16
  },
  video: {
    marginTop: 0,
    marginBottom: 16,
    borderRadius: 8,
    aspectRatio: 16 / 9,
    backgroundColor: normalizeColor("#000000")
  },
  inlineImage: { size: 20 },
  thematicBreak: {
    color: normalizeColor("#E5E7EB"),
    height: 1,
    marginTop: 24,
    marginBottom: 24
  },
  table: {
    fontSize: 14,
    fontFamily: getSystemFont(),
    fontWeight: "",
    color: defaultTextColor,
    marginTop: 0,
    marginBottom: 16,
    lineHeight: Platform2.select({ ios: 20, android: 22, default: 22 }),
    headerFontFamily: "",
    headerBackgroundColor: normalizeColor("#F3F4F6"),
    headerTextColor: normalizeColor("#111827"),
    rowEvenBackgroundColor: normalizeColor("#FFFFFF"),
    rowOddBackgroundColor: normalizeColor("#F9FAFB"),
    borderColor: normalizeColor("#E5E7EB"),
    borderWidth: 1,
    borderRadius: 6,
    cellPaddingHorizontal: 12,
    cellPaddingVertical: 8,
    horizontalOverflow: 0,
    align: ""
  },
  math: {
    fontSize: 20,
    color: defaultTextColor,
    backgroundColor: normalizeColor("#F3F4F6"),
    padding: 12,
    marginTop: 0,
    marginBottom: 16,
    textAlign: "center"
  },
  inlineMath: { color: defaultTextColor },
  taskList: {
    checkedColor: Platform2.select({
      ios: normalizeColor("#007AFF"),
      android: normalizeColor("#2196F3"),
      default: normalizeColor("#007AFF")
    }),
    borderColor: normalizeColor("#9E9E9E"),
    checkboxSize: 14,
    checkboxBorderRadius: 3,
    checkmarkColor: normalizeColor("#FFFFFF"),
    checkedTextColor: normalizeColor("#000000"),
    checkedStrikethrough: false
  },
  spoiler: {
    color: normalizeColor("#374151"),
    particles: { density: 8, speed: 20 },
    solid: { borderRadius: 4 }
  },
  superscript: {
    fontScale: Platform2.select({ android: 0.65, default: 0.75 }),
    baselineOffsetScale: 0.35
  },
  subscript: {
    fontScale: Platform2.select({ android: 0.65, default: 0.75 }),
    baselineOffsetScale: 0.2
  },
  highlight: {
    color: defaultTextColor,
    backgroundColor: normalizeColor("#FEF08A")
  }
});
var refCache = /* @__PURE__ */ new WeakMap();
var structuralCache = [];
var LRU_MAX = 8;
var styleReferenceKeys = Object.keys(DEFAULT_NORMALIZED_STYLE);
var normalizeMarkdownStyle = (style) => {
  if (!style || Object.keys(style).length === 0)
    return DEFAULT_NORMALIZED_STYLE;
  const refHit = refCache.get(style);
  if (refHit) return refHit;
  const structIdx = structuralCache.findIndex(
    (e) => isStyleEqual(e.style, style, styleReferenceKeys)
  );
  if (structIdx !== -1) {
    const entry = structuralCache.splice(structIdx, 1)[0];
    structuralCache.unshift(entry);
    refCache.set(style, entry.result);
    return entry.result;
  }
  const result = {};
  Object.keys(DEFAULT_NORMALIZED_STYLE).forEach((key) => {
    if (Array.isArray(DEFAULT_NORMALIZED_STYLE[key])) return;
    const userValue = style[key];
    result[key] = mergeSubStyle(
      DEFAULT_NORMALIZED_STYLE[key],
      userValue
    );
  });
  const transparent = normalizeColor("transparent");
  const linkBase = result.link;
  result.linkVariants = normalizeLinkVariantEntries(style.linkVariants).map(
    ([pattern, override]) => {
      const pill = normalizeLinkPillStyle(override);
      return {
        pattern,
        pill: {
          ...pill,
          iconTintColor: normalizeColor(pill.iconTintColor),
          borderColor: normalizeColor(pill.borderColor) ?? transparent
        },
        fontFamily: override.fontFamily ?? linkBase.fontFamily,
        color: (override.color ? normalizeColor(override.color) : null) ?? linkBase.color,
        underline: override.underline ?? linkBase.underline,
        backgroundColor: override.backgroundColor ? normalizeColor(override.backgroundColor) ?? transparent : transparent
      };
    }
  );
  if (style.taskList?.checkboxSize === void 0) {
    const listSize = result.list.fontSize;
    result.taskList.checkboxSize = Math.round(
      listSize * 0.9
    );
  }
  const image = result.image;
  if (!image.resizeMode && (image.maxHeight > 0 || image.aspectRatio > 0)) {
    result.image.resizeMode = "cover";
  }
  if (!style.highlight?.color) {
    const paragraphColor = result.paragraph.color;
    result.highlight.color = paragraphColor;
  }
  result.blockquote.admonitions = resolveAdmonitionColors(
    style.blockquote?.admonitions
  );
  const codeBlock = result.codeBlock;
  const userSyntaxColors = style.codeBlock?.syntaxColors;
  const resolvedSyntaxColors = {};
  for (const token in DEFAULT_CODE_BLOCK_SYNTAX_COLORS) {
    const publicKey = PUBLIC_SYNTAX_TOKEN_KEYS[token] ?? token;
    const userValue = userSyntaxColors?.[publicKey];
    if (typeof userValue === "string") {
      resolvedSyntaxColors[token] = normalizeColor(userValue) ?? DEFAULT_CODE_BLOCK_SYNTAX_COLORS[token];
    } else if (INHERIT_SYNTAX_TOKENS.has(token)) {
      resolvedSyntaxColors[token] = codeBlock.color;
    } else {
      resolvedSyntaxColors[token] = DEFAULT_CODE_BLOCK_SYNTAX_COLORS[token];
    }
  }
  codeBlock.syntaxColors = resolvedSyntaxColors;
  const finalResult = Object.freeze(result);
  refCache.set(style, finalResult);
  structuralCache.unshift({ style, result: finalResult });
  if (structuralCache.length > LRU_MAX) structuralCache.pop();
  return finalResult;
};

// packages/react-native-enriched-markdown/src/linkContextMenuUtils.ts
function normalizeLinkContextMenuItems(menus) {
  return normalizeLinkPatternEntries(
    menus,
    "[EnrichedMarkdownText] linkContextMenuItems"
  ).flatMap(([pattern, items]) => {
    const visible = items.filter((item) => item.visible !== false).map((item) => ({
      text: item.text,
      icon: item.icon ?? "",
      disabled: item.disabled ?? false,
      destructive: item.destructive ?? false
    }));
    return visible.length > 0 ? [{ pattern, items: visible }] : [];
  });
}
function isLinkContextMenuItemsEqual(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index];
    return entry.pattern === other.pattern && entry.items.length === other.items.length && entry.items.every((item, itemIndex) => {
      const otherItem = other.items[itemIndex];
      return item.text === otherItem.text && item.icon === otherItem.icon && item.disabled === otherItem.disabled && item.destructive === otherItem.destructive;
    });
  });
}
function dispatchLinkContextMenuItem(menus, pattern, itemText, url) {
  if (!menus || !Object.prototype.hasOwnProperty.call(menus, pattern)) return;
  const item = menus[pattern]?.find((candidate) => candidate.text === itemText);
  if (item && item.visible !== false && !item.disabled) item.onPress({ url });
}

// packages/react-native-enriched-markdown/src/accessibilityLabelDefaults.ts
var DEFAULT_ACCESSIBILITY_LABELS = {
  list: {
    bulletPoint: "Bullet point",
    nestedBulletPoint: "Nested bullet point",
    orderedItem: "List item {n}",
    nestedOrderedItem: "Nested list item {n}"
  },
  blockquote: {
    quote: "Blockquote",
    nestedQuote: "Nested blockquote"
  },
  table: {
    row: "Row {n}: {content}"
  },
  math: {
    equation: "Math: {latex}"
  },
  rotor: {
    headings: "Headings",
    links: "Links",
    images: "Images"
  }
};
function resolveAccessibilityLabels(labels) {
  return {
    list: {
      bulletPoint: labels?.list?.bulletPoint ?? DEFAULT_ACCESSIBILITY_LABELS.list.bulletPoint,
      nestedBulletPoint: labels?.list?.nestedBulletPoint ?? DEFAULT_ACCESSIBILITY_LABELS.list.nestedBulletPoint,
      orderedItem: labels?.list?.orderedItem ?? DEFAULT_ACCESSIBILITY_LABELS.list.orderedItem,
      nestedOrderedItem: labels?.list?.nestedOrderedItem ?? DEFAULT_ACCESSIBILITY_LABELS.list.nestedOrderedItem
    },
    blockquote: {
      quote: labels?.blockquote?.quote ?? DEFAULT_ACCESSIBILITY_LABELS.blockquote.quote,
      nestedQuote: labels?.blockquote?.nestedQuote ?? DEFAULT_ACCESSIBILITY_LABELS.blockquote.nestedQuote
    },
    table: {
      row: labels?.table?.row ?? DEFAULT_ACCESSIBILITY_LABELS.table.row
    },
    math: {
      equation: labels?.math?.equation ?? DEFAULT_ACCESSIBILITY_LABELS.math.equation
    },
    rotor: {
      headings: labels?.rotor?.headings ?? DEFAULT_ACCESSIBILITY_LABELS.rotor.headings,
      links: labels?.rotor?.links ?? DEFAULT_ACCESSIBILITY_LABELS.rotor.links,
      images: labels?.rotor?.images ?? DEFAULT_ACCESSIBILITY_LABELS.rotor.images
    }
  };
}

// packages/react-native-enriched-markdown/src/normalizeMenuItem.ts
var warned = /* @__PURE__ */ new Set();
var warnOnce = (key, msg) => {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(msg);
};
var normalizeMenuItem = (raw, defaultEnabled, defaultLabel) => {
  if (raw === void 0)
    return { enabled: defaultEnabled, label: defaultLabel };
  const obj = typeof raw === "object" && raw !== null ? raw : {};
  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : defaultEnabled,
    label: typeof obj.label === "string" ? obj.label : defaultLabel
  };
};
var normalizeLegacyBooleanMenuItem = (raw, parentProp, field, defaultEnabled, defaultLabel) => {
  if (typeof raw === "boolean") {
    warnOnce(
      `${parentProp}.${field}`,
      `[react-native-enriched-markdown] ${parentProp}.${field} as a boolean is deprecated; use { enabled: ${raw} }. The boolean form will be removed in 0.8.`
    );
    return { enabled: raw, label: defaultLabel };
  }
  return normalizeMenuItem(raw, defaultEnabled, defaultLabel);
};

// packages/react-native-enriched-markdown/src/native/EnrichedMarkdownText.tsx
import { jsx } from "react/jsx-runtime";
var DEFAULT_COPY_LABEL = "Copy";
var DEFAULT_COPY_AS_MARKDOWN_LABEL = "Copy as Markdown";
var DEFAULT_COPY_IMAGE_URL_LABEL = "Copy Image URL";
var DEFAULT_COPY_IMAGE_URLS_LABEL = "Copy {count} Image URLs";
var buildPluralTemplates = (pluralLabels, singularLabel) => {
  if (!pluralLabels) return [];
  const IntlRef = Intl;
  if (typeof IntlRef.PluralRules !== "function") return [];
  let pluralRules;
  try {
    pluralRules = new IntlRef.PluralRules();
  } catch {
    return [];
  }
  const { other } = pluralLabels;
  const byCategory = {
    zero: pluralLabels.zero ?? other,
    one: pluralLabels.one ?? other,
    two: pluralLabels.two ?? other,
    few: pluralLabels.few ?? other,
    many: pluralLabels.many ?? other,
    other
  };
  const templates = [];
  for (let n = 0; n <= 100; n++) {
    templates.push(
      n === 1 ? singularLabel : byCategory[pluralRules.select(n)] ?? other
    );
  }
  return templates;
};
var defaultMd4cFlags = {
  underline: false,
  superscript: false,
  subscript: false,
  latexMath: true,
  highlight: false,
  hardSoftBreaks: false,
  preserveBlankLines: false,
  admonitions: true
};
var EnrichedMarkdownText = ({
  markdown,
  markdownStyle = {},
  containerStyle,
  onLinkPress,
  onLinkLongPress,
  onImagePress,
  onTaskListItemPress,
  enableTaskListItemToggle = true,
  onCopyPress,
  onLatexError,
  onCodeBlockPress,
  enableBlockContextMenu = true,
  enableLinkPreview,
  selectable = true,
  md4cFlags = defaultMd4cFlags,
  allowFontScaling = true,
  maxFontSizeMultiplier,
  allowTrailingMargin = false,
  flavor = "commonmark",
  streamingAnimation = false,
  streamingConfig,
  spoilerOverlay = "particles",
  contextMenuItems,
  linkContextMenuItems,
  imageRequestHeaders,
  linkPillContent,
  linkRecognition,
  selectionMenuConfig,
  accessibilityLabels,
  selectionColor,
  selectionHandleColor,
  textBreakStrategy,
  lineBreakStrategyIOS,
  writingDirection = "first-strong",
  numberOfLines,
  ellipsizeMode,
  renderers: _renderers,
  ...rest
}) => {
  const linkRecognitionRef = useRef(
    void 0
  );
  const nativeLinkRecognition = useMemo(() => {
    const next = toNativeLinkRecognition(linkRecognition);
    if (!isLinkRecognitionEqual(linkRecognitionRef.current, next)) {
      linkRecognitionRef.current = next;
    }
    return linkRecognitionRef.current;
  }, [linkRecognition]);
  const normalizedStyleRef = useRef(null);
  const normalized = normalizeMarkdownStyle(markdownStyle);
  if (normalizedStyleRef.current !== normalized) {
    normalizedStyleRef.current = normalized;
  }
  const normalizedStyle = normalizedStyleRef.current;
  const normalizedMd4cFlags = useMemo(
    () => ({
      underline: md4cFlags.underline ?? false,
      superscript: md4cFlags.superscript ?? false,
      subscript: md4cFlags.subscript ?? false,
      latexMath: md4cFlags.latexMath ?? true,
      highlight: md4cFlags.highlight ?? false,
      hardSoftBreaks: md4cFlags.hardSoftBreaks ?? false,
      preserveBlankLines: md4cFlags.preserveBlankLines ?? false,
      // Admonitions are a GitHub-flavor feature; force them off in commonmark so
      // `> [!NOTE]` renders as a plain blockquote.
      admonitions: flavor === "github" ? md4cFlags.admonitions ?? true : false
    }),
    [md4cFlags, flavor]
  );
  const contextMenuCallbacksRef = useRef(/* @__PURE__ */ new Map());
  useEffect(() => {
    const callbacksMap = /* @__PURE__ */ new Map();
    if (contextMenuItems) {
      for (const item of contextMenuItems) {
        callbacksMap.set(item.text, item.onPress);
      }
    }
    contextMenuCallbacksRef.current = callbacksMap;
  }, [contextMenuItems]);
  const nativeContextMenuItems = useMemo(
    () => contextMenuItems?.filter((item) => item.visible !== false).map((item) => ({ text: item.text, icon: item.icon })),
    [contextMenuItems]
  );
  const linkContextMenuItemsRef = useRef(linkContextMenuItems);
  linkContextMenuItemsRef.current = linkContextMenuItems;
  const nativeLinkContextMenuItemsRef = useRef([]);
  const nativeLinkContextMenuItems = useMemo(() => {
    const next = normalizeLinkContextMenuItems(linkContextMenuItems);
    if (!isLinkContextMenuItemsEqual(nativeLinkContextMenuItemsRef.current, next)) {
      nativeLinkContextMenuItemsRef.current = next;
    }
    return nativeLinkContextMenuItemsRef.current;
  }, [linkContextMenuItems]);
  const handleLinkContextMenuItemPress = useCallback(
    (event) => {
      const { url, pattern, itemText } = event.nativeEvent;
      dispatchLinkContextMenuItem(
        linkContextMenuItemsRef.current,
        pattern,
        itemText,
        url
      );
    },
    []
  );
  const nativeImageRequestHeaders = useMemo(
    () => imageRequestHeaders ? Object.entries(imageRequestHeaders).map(([name, value]) => ({ name, value })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : void 0,
    [imageRequestHeaders]
  );
  const linkPillContentRef = useRef(void 0);
  const nativeLinkPillContent = useMemo(() => {
    const next = normalizeLinkPillContent(linkPillContent);
    if (!isLinkPillContentEqual(linkPillContentRef.current, next)) {
      linkPillContentRef.current = next;
    }
    return linkPillContentRef.current;
  }, [linkPillContent]);
  const handleContextMenuItemPress = useCallback(
    (e) => {
      const { itemText, selectedText, selectionStart, selectionEnd } = e.nativeEvent;
      const callback = contextMenuCallbacksRef.current.get(itemText);
      callback?.({
        text: selectedText,
        selection: { start: selectionStart, end: selectionEnd }
      });
    },
    []
  );
  const handleLinkPress = useCallback(
    (e) => {
      const { url, sourceType } = e.nativeEvent;
      onLinkPress?.({
        url,
        sourceType
      });
    },
    [onLinkPress]
  );
  const handleLinkLongPress = useCallback(
    (e) => {
      const { url } = e.nativeEvent;
      onLinkLongPress?.({ url });
    },
    [onLinkLongPress]
  );
  const handleImagePress = useCallback(
    (e) => {
      const { url, altText } = e.nativeEvent;
      onImagePress?.({ url, altText });
    },
    [onImagePress]
  );
  const handleTaskListItemPress = useCallback(
    (e) => {
      const { index, checked, text } = e.nativeEvent;
      onTaskListItemPress?.({ index, checked, text });
    },
    [onTaskListItemPress]
  );
  const handleCopyPress = useCallback(
    (e) => {
      const { code, language } = e.nativeEvent;
      onCopyPress?.({ code, language });
    },
    [onCopyPress]
  );
  const handleLatexError = useCallback(
    (e) => {
      const { source, message, displayMode } = e.nativeEvent;
      onLatexError?.({ source, message: message || void 0, displayMode });
    },
    [onLatexError]
  );
  const handleCodeBlockPress = useCallback(
    (e) => {
      const { code, language } = e.nativeEvent;
      onCodeBlockPress?.({ code, language });
    },
    [onCodeBlockPress]
  );
  const tableMode = streamingConfig?.tableMode ?? "progressive";
  const codeBlockMode = streamingConfig?.codeBlockMode ?? "progressive";
  const normalizedStreamingConfig = useMemo(
    () => ({ tableMode, codeBlockMode }),
    [tableMode, codeBlockMode]
  );
  const normalizedSelectionMenuConfig = useMemo(() => {
    const config = selectionMenuConfig;
    const copy = normalizeMenuItem(config?.copy, true, DEFAULT_COPY_LABEL);
    const copyAsMarkdown = normalizeLegacyBooleanMenuItem(
      config?.copyAsMarkdown,
      "selectionMenuConfig",
      "copyAsMarkdown",
      true,
      DEFAULT_COPY_AS_MARKDOWN_LABEL
    );
    const copyImageUrl = normalizeLegacyBooleanMenuItem(
      config?.copyImageUrl,
      "selectionMenuConfig",
      "copyImageUrl",
      true,
      DEFAULT_COPY_IMAGE_URL_LABEL
    );
    const pluralLabels = config?.copyImageUrl?.pluralLabels;
    return {
      copyAsMarkdown: copyAsMarkdown.enabled,
      copyImageUrl: copyImageUrl.enabled,
      copyLabel: copy.label,
      copyAsMarkdownLabel: copyAsMarkdown.label,
      copyImageUrlLabel: copyImageUrl.label,
      copyImageUrlsLabel: pluralLabels?.other ?? DEFAULT_COPY_IMAGE_URLS_LABEL,
      copyImageUrlPluralTemplates: buildPluralTemplates(
        pluralLabels,
        copyImageUrl.label
      )
    };
  }, [selectionMenuConfig]);
  const resolvedAccessibilityLabels = useMemo(
    () => resolveAccessibilityLabels(accessibilityLabels),
    [accessibilityLabels]
  );
  const sharedProps = {
    markdown,
    linkRecognition: nativeLinkRecognition,
    markdownStyle: normalizedStyle,
    onLinkPress: handleLinkPress,
    onLinkLongPress: handleLinkLongPress,
    onImagePress: handleImagePress,
    enableImagePress: onImagePress != null,
    onTaskListItemPress: handleTaskListItemPress,
    enableTaskListItemToggle,
    onCopyPress: handleCopyPress,
    onLatexError: handleLatexError,
    onCodeBlockPress: handleCodeBlockPress,
    enableCodeBlockPress: onCodeBlockPress != null,
    enableBlockContextMenu,
    enableLinkPreview: onLinkLongPress == null && (enableLinkPreview ?? true),
    selectable,
    md4cFlags: normalizedMd4cFlags,
    isGFM: flavor === "github",
    allowFontScaling,
    maxFontSizeMultiplier,
    allowTrailingMargin,
    streamingAnimation,
    streamingConfig: normalizedStreamingConfig,
    spoilerOverlay,
    style: containerStyle,
    contextMenuItems: nativeContextMenuItems,
    linkContextMenuItems: nativeLinkContextMenuItems,
    onLinkContextMenuItemPress: handleLinkContextMenuItemPress,
    imageRequestHeaders: nativeImageRequestHeaders,
    linkPillContent: nativeLinkPillContent,
    selectionMenuConfig: normalizedSelectionMenuConfig,
    accessibilityLabels: resolvedAccessibilityLabels,
    onContextMenuItemPress: handleContextMenuItemPress,
    selectionColor,
    selectionHandleColor,
    textBreakStrategy,
    lineBreakStrategyIOS,
    writingDirection,
    numberOfLines,
    ellipsizeMode,
    ...rest
  };
  if (flavor === "github") {
    return /* @__PURE__ */ jsx(EnrichedMarkdown_default, { ...sharedProps });
  }
  return /* @__PURE__ */ jsx(EnrichedMarkdownText_default, { ...sharedProps });
};
var EnrichedMarkdownText_default2 = EnrichedMarkdownText;
export {
  EnrichedMarkdownText,
  EnrichedMarkdownText_default2 as default
};

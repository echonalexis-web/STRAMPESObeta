// Tiny, dependency-free Markdown reader for the User Manual. It supports only
// what content/userManual.md uses: #/##/### headings, paragraphs, bullet and
// numbered lists (one nested level), tables, blockquotes, horizontal rules and
// the inline forms **bold**, *italic*, `code` and [text](link). The output is
// plain data; the page renders it with React elements, so no HTML is ever
// injected.

// GitHub-style heading id, so the manual's own "#62-managed-admin-accounts"
// links resolve: lowercase, drop punctuation, spaces become hyphens.
export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

// Inline text -> [{ type: "text"|"strong"|"em"|"code"|"link", ... }].
export function parseInline(text) {
  const out = [];
  let rest = String(text || "");
  const push = (node) => {
    if (node.type === "text" && !node.value) return;
    out.push(node);
  };
  const patterns = [
    { type: "code", re: /^`([^`]+)`/ },
    { type: "strong", re: /^\*\*([^*]+?)\*\*/ },
    { type: "em", re: /^\*([^*\s][^*]*?)\*/ },
    { type: "link", re: /^\[([^\]]+)\]\(([^)\s]+)\)/ },
  ];
  let buffer = "";
  while (rest.length) {
    let matched = false;
    for (const { type, re } of patterns) {
      const m = rest.match(re);
      if (!m) continue;
      push({ type: "text", value: buffer });
      buffer = "";
      if (type === "code") push({ type, value: m[1] });
      else if (type === "link") push({ type, children: parseInline(m[1]), href: m[2] });
      else push({ type, children: parseInline(m[1]) });
      rest = rest.slice(m[0].length);
      matched = true;
      break;
    }
    if (!matched) {
      buffer += rest[0];
      rest = rest.slice(1);
    }
  }
  push({ type: "text", value: buffer });
  return out;
}

const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const LIST_ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

// Lines -> list node, consuming continuous list lines. Items indented deeper
// than the first one become the previous item's `children` (nested list).
function readList(lines, start) {
  const first = lines[start].match(LIST_ITEM);
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = lines[i].match(LIST_ITEM);
    if (!m) break;
    const indent = m[1].length;
    if (indent < baseIndent) break;
    if (indent > baseIndent) {
      const nested = readList(lines, i);
      if (items.length) items[items.length - 1].children = nested.node;
      i = nested.next;
      continue;
    }
    items.push({ inline: parseInline(m[3]), children: null });
    i += 1;
  }
  return { node: { type: "list", ordered, items }, next: i };
}

export function parseBlocks(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      const text = heading[2].trim();
      blocks.push({ type: "heading", level: heading[1].length, text, id: slugify(text) });
      i += 1;
      continue;
    }
    if (/^---+\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }
    if (line.startsWith(">")) {
      const quoted = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        quoted.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", inline: parseInline(quoted.join(" ")) });
      continue;
    }
    if (line.trim().startsWith("|") && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({
        type: "table",
        head: head.map(parseInline),
        rows: rows.map((r) => r.map(parseInline)),
        headText: head,
      });
      continue;
    }
    if (LIST_ITEM.test(line)) {
      const { node, next } = readList(lines, i);
      blocks.push(node);
      i = next;
      continue;
    }
    const paragraph = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|---+\s*$|>)/.test(lines[i]) &&
      !LIST_ITEM.test(lines[i]) &&
      !lines[i].trim().startsWith("|")
    ) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", inline: parseInline(paragraph.join(" ")) });
  }
  return blocks;
}

// Plain text of an inline tree (used for search).
export function inlineText(nodes) {
  return (nodes || [])
    .map((n) => (n.children ? inlineText(n.children) : n.value || ""))
    .join("");
}

function blockText(block) {
  switch (block.type) {
    case "heading":
      return block.text;
    case "paragraph":
    case "quote":
      return inlineText(block.inline);
    case "list":
      return block.items
        .map((it) => inlineText(it.inline) + (it.children ? " " + blockText(it.children) : ""))
        .join(" ");
    case "table":
      return [block.head, ...block.rows].map((r) => r.map(inlineText).join(" ")).join(" ");
    default:
      return "";
  }
}

// Which signed-in/visitor audiences each numbered Part is written for.
// "all" parts are always shown.
const PART_AUDIENCE = {
  1: ["all"],
  2: ["public"],
  3: ["jobseeker"],
  4: ["employer"],
  5: ["admin"],
  6: ["superadmin"],
  7: ["jobseeker", "employer", "admin", "superadmin"],
  8: ["all"],
};

// Markdown -> { intro: Block[], parts: [{ id, num, title, audience, blocks, sections, text }] }.
// A part is everything from one "##" heading to the next; sections are its "###" headings.
export function parseManual(markdown) {
  const blocks = parseBlocks(markdown);
  const intro = [];
  const parts = [];
  let current = null;
  let section = null;
  for (const block of blocks) {
    if (block.type === "heading" && block.level === 1) continue;
    if (block.type === "rule") continue;
    if (block.type === "heading" && block.level === 2) {
      const num = Number((block.text.match(/^Part\s+(\d+)/i) || [])[1]) || null;
      current = {
        id: block.id,
        num,
        title: block.text,
        audience: PART_AUDIENCE[num] || ["all"],
        blocks: [block],
        heading: block,
        lead: [],
        sections: [],
      };
      section = null;
      parts.push(current);
      continue;
    }
    if (!current) {
      intro.push(block);
      continue;
    }
    if (block.type === "heading" && block.level === 3) {
      section = { id: block.id, title: block.text, heading: block, blocks: [] };
      current.sections.push(section);
    } else if (section) {
      section.blocks.push(block);
    } else {
      current.lead.push(block);
    }
    current.blocks.push(block);
  }
  for (const part of parts) {
    part.text = part.blocks.map(blockText).join(" ").toLowerCase();
    // Top-level numbered steps across the Part (nested bullets are not counted).
    part.stepCount = part.blocks.reduce(
      (n, b) => n + (b.type === "list" && b.ordered ? b.items.length : 0),
      0
    );
  }
  return { intro, parts };
}

// A paragraph that opens with a bold "Tip:", "Important:", "Note:" or "Warning:"
// lead-in is shown as a callout. Returns { kind, rest } or null. Only lead-ins
// that already exist in the manual text are recognised; nothing is invented.
export function calloutOf(block) {
  if (!block || block.type !== "paragraph") return null;
  const [first, ...rest] = block.inline;
  if (!first || first.type !== "strong") return null;
  const label = inlineText(first.children).trim().replace(/[:.]$/, "").toLowerCase();
  if (!["tip", "important", "note", "warning"].includes(label)) return null;
  if (!/[:.]s*$/.test(inlineText(first.children).trim()) && !/^s*:/.test(rest[0]?.value || "")) return null;
  return { kind: label, label: inlineText(first.children).trim().replace(/[:.]$/, ""), rest };
}

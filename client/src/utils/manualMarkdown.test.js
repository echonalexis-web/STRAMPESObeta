import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBlocks, parseInline, parseManual, slugify } from "./manualMarkdown.js";

const manualPath = fileURLToPath(new URL("../content/userManual.md", import.meta.url));

test("slugify matches the manual's own anchor links", () => {
  assert.equal(slugify("6.2 Managed Admin Accounts"), "62-managed-admin-accounts");
  assert.equal(slugify("Part 1. Getting started (everyone)"), "part-1-getting-started-everyone");
  assert.equal(slugify("Part 8. Troubleshooting and FAQ"), "part-8-troubleshooting-and-faq");
});

test("parseInline handles bold, code, links and plain text", () => {
  const nodes = parseInline("Use **Settings** or `09171234567`, see [4.3](#43-x).");
  assert.deepEqual(
    nodes.map((n) => n.type),
    ["text", "strong", "text", "code", "text", "link", "text"]
  );
  assert.equal(nodes[5].href, "#43-x");
});

test("parseBlocks reads tables, nested lists and quotes", () => {
  const blocks = parseBlocks(
    ["| A | B |", "|---|---|", "| 1 | 2 |", "", "1. One", "   - nested", "2. Two", "", "> note"].join("\n")
  );
  assert.deepEqual(blocks.map((b) => b.type), ["table", "list", "quote"]);
  assert.equal(blocks[0].rows.length, 1);
  assert.equal(blocks[1].ordered, true);
  assert.equal(blocks[1].items.length, 2);
  assert.equal(blocks[1].items[0].children.items.length, 1);
});

test("the real manual parses into 8 parts, every anchor link resolves, no raw markup left", () => {
  const md = readFileSync(manualPath, "utf8");
  const { parts, intro } = parseManual(md);
  assert.equal(parts.length, 8);
  assert.ok(intro.length > 0);
  const ids = new Set();
  for (const p of parts) {
    ids.add(p.id);
    p.sections.forEach((s) => ids.add(s.id));
  }
  const links = [...md.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length > 0);
  for (const link of links) assert.ok(ids.has(link), `dangling anchor: #${link}`);
  assert.ok(!parts.some((p) => /\*\*|\]\(/.test(p.text)), "unparsed markdown left in text");
});

test("parts expose lead, per-section blocks, step counts and the Warning callout", async () => {
  const { calloutOf } = await import("./manualMarkdown.js");
  const md = readFileSync(manualPath, "utf8");
  const { parts } = parseManual(md);
  const part1 = parts[0];
  assert.ok(part1.sections.length >= 9);
  assert.ok(part1.sections.every((s) => s.heading && Array.isArray(s.blocks)));
  assert.ok(part1.stepCount > 0);
  const callouts = parts.flatMap((p) => p.blocks.map(calloutOf).filter(Boolean));
  assert.ok(callouts.some((c) => c.kind === "warning"));
});

test("manual-screens.json maps real section ids to well-formed screens", () => {
  const manifest = JSON.parse(
    readFileSync(fileURLToPath(new URL("../content/manual-screens.json", import.meta.url)), "utf8")
  );
  const { parts } = parseManual(readFileSync(manualPath, "utf8"));
  const ids = new Set(parts.flatMap((p) => p.sections.map((s) => s.id)));
  for (const [id, entry] of Object.entries(manifest.sections)) {
    assert.ok(ids.has(id), `unknown section id: ${id}`);
    assert.ok(entry.screens.length > 0);
    for (const s of entry.screens) {
      assert.ok(["phone", "desktop"].includes(s.device), `${id}: bad device`);
      assert.match(s.file, /\.webp$/);
      assert.ok(s.path.startsWith("/"), `${id}: path`);
      assert.ok(s.alt.length > 10, `${id}: alt text`);
    }
  }
  for (const k of ["desktop", "phone"]) assert.ok(manifest.hero[k].file && manifest.hero[k].alt);
});

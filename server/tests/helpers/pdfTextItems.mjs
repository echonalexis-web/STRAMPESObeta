/**
 * Prints the text items of one or more PDFs as JSON, in PDF point space
 * (origin bottom-left, matching pdf-lib). The output is an array with one
 * entry per input file, each an array of { page, text, x, y, width }.
 * Used by server/tests/nsrpFormService.rev3.test.js, which cannot import the
 * ESM-only pdfjs-dist inside Jest, so it runs this script as a child process.
 *
 * Usage: node server/tests/helpers/pdfTextItems.mjs <a.pdf> [b.pdf ...]
 */
import fs from "fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const files = process.argv.slice(2);

const readItems = async (inputPath) => {
  const data = new Uint8Array(fs.readFileSync(inputPath));
  const doc = await getDocument({ data }).promise;
  const items = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();
    content.items
      .filter((item) => item.str && item.str.trim())
      .forEach((item) => {
        const [, , , , x, y] = item.transform;
        items.push({ page: pageNum, text: item.str, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, width: Math.round(item.width * 10) / 10 });
      });
  }
  return items;
};

(async () => {
  const all = [];
  for (const file of files) all.push(await readItems(file));
  process.stdout.write(JSON.stringify(all));
})();

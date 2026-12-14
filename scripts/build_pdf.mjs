// Renders setlist.html to setlist.pdf (and writes setlist.csv) with headless Chromium.
// Usage: node scripts/build_pdf.mjs   (run from the repo root)
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const root = process.cwd();
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "");
  try {
    const body = await readFile(join(root, path || "index.html"));
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/setlist.html`, { waitUntil: "networkidle" });
await page.waitForSelector("body[data-ready]", { timeout: 30000 });
// Same model, same CSV the page offers.
const csv = await page.evaluate(async () => {
  const d = await import("./assets/data.js");
  return d.toCsv(await d.loadModel());
});
await writeFile("setlist.csv", csv);
await page.emulateMedia({ media: "print" });
await page.pdf({
  path: "setlist.pdf",
  format: "A4",
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: `<div style="font:7pt Arial;color:#888;width:100%;padding:0 13mm;display:flex;justify-content:space-between"><span>Mark &amp; Robert · Set list for the DJ</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`,
  margin: { top: "12mm", bottom: "16mm", left: "0", right: "0" },
});
await browser.close();
server.close();
console.log("setlist.pdf and setlist.csv written");

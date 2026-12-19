#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'index.html');
const distDir = path.join(__dirname, 'dist');
const outPath = path.join(distDir, 'mcp-workbench.standalone.html');

let html = fs.readFileSync(indexPath, 'utf8');

// Inline local stylesheet links (<link rel="stylesheet" href="styles/..." />)
html = html.replace(
  /<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g,
  (match, href) => {
    if (/^https?:\/\//i.test(href)) return match;
    const cssPath = path.join(__dirname, href);
    const css = fs.readFileSync(cssPath, 'utf8').replace(/<\/style>/gi, '<\\/style>');
    return `<style data-inlined-from="${href}">\n${css}\n</style>`;
  }
);

// Inline local classic scripts (<script src="..."></script>)
html = html.replace(
  /<script\s+src="([^"]+)"><\/script>/g,
  (match, src) => {
    if (/^https?:\/\//i.test(src)) return match;
    const jsPath = path.join(__dirname, src);
    const js = fs.readFileSync(jsPath, 'utf8').replace(/<\/script>/gi, '<\\/script>');
    return `<script data-inlined-from="${src}">\n${js}\n</script>`;
  }
);

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built standalone HTML: ${outPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);

import { promises as fs } from "node:fs";
import path from "node:path";
import { getConfig } from "./config";

/**
 * HelpDoc retrieval for grounding test steps in real UI click-paths.
 *
 * v1: keyword-scored search over markdown files in HELPDOCS_DIR (split into
 * chunks at #/##/### headings). The `searchHelpDocs` signature is what the
 * pipeline depends on, so swapping in a vector store later is a local change.
 */

export interface HelpDocChunk {
  source: string; // file name
  heading: string;
  text: string;
}

let cache: HelpDocChunk[] | undefined;

export function chunkMarkdown(source: string, content: string): HelpDocChunk[] {
  const chunks: HelpDocChunk[] = [];
  let heading = source;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text) chunks.push({ source, heading, text });
    buffer = [];
  };

  for (const line of content.split(/\r?\n/)) {
    const m = /^#{1,3}\s+(.*)$/.exec(line);
    if (m) {
      flush();
      heading = m[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return chunks;
}

async function loadChunks(): Promise<HelpDocChunk[]> {
  if (cache) return cache;

  // The docs folder is configurable (HELPDOCS_DIR) and read at runtime on purpose, so
  // tell Turbopack not to trace the whole project for these filesystem calls.
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), getConfig().HELPDOCS_DIR);
  let names: string[];
  try {
    names = (await fs.readdir(/*turbopackIgnore: true*/ dir)).filter(
      (f) => f.toLowerCase().endsWith(".md") && f.toLowerCase() !== "readme.md",
    );
  } catch {
    return []; // no docs folder yet — generation still works, just ungrounded
  }

  const chunks: HelpDocChunk[] = [];
  for (const name of names) {
    const file = path.join(/*turbopackIgnore: true*/ dir, name);
    chunks.push(...chunkMarkdown(name, await fs.readFile(file, "utf8")));
  }

  // In dev, re-read on every call so edits to the docs show up without a restart.
  if (process.env.NODE_ENV === "production") cache = chunks;
  return chunks;
}

const tokenize = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);

export async function searchHelpDocs(query: string, limit = 3): Promise<HelpDocChunk[]> {
  const tokens = [...new Set(tokenize(query))];
  if (tokens.length === 0) return [];

  const scored = (await loadChunks()).map((chunk) => {
    const heading = chunk.heading.toLowerCase();
    const text = chunk.text.toLowerCase();
    let score = 0;
    for (const t of tokens) {
      if (heading.includes(t)) score += 3;
      if (text.includes(t)) score += 1;
    }
    return { chunk, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.chunk);
}

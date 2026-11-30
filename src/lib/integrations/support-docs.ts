import { getConfig } from "../config";
import { searchHelpDocs } from "../helpdocs";
import { fetchJson } from "../http";
import { errorMessage, firstString, isObject } from "../json";

/**
 * Support documentation connector — Trimble Agent Studio "Vista Helper".
 *
 * ASSUMED CONTRACT (confirm against the real Agent Studio API):
 *   POST SUPPORT_DOCS_URL   body: { "query": string, "limit": number }
 *   auth header SUPPORT_DOCS_AUTH_HEADER ("Authorization" → "Bearer <token>", otherwise the raw token)
 * The response is read leniently (see `normalizeSupportDocs`): a list of documents,
 * a `{ results | documents | sources | … : [...] }` wrapper, and/or an `answer` text.
 *
 * With USE_MOCKS=true, or no SUPPORT_DOCS_URL, the local markdown in HELPDOCS_DIR is
 * searched instead. If Vista Helper fails, we fall back to local docs and say so.
 */

export interface SupportDoc {
  title: string;
  content: string;
  source?: string;
}

export interface SupportDocResult {
  docs: SupportDoc[];
  provider: "vista-helper" | "local";
  /** Set when Vista Helper failed and local docs were used instead. */
  warning?: string;
}

const MAX_DOC_CHARS = 3000;
const TIMEOUT_MS = 30_000;

export async function searchSupportDocs(query: string, limit = 3): Promise<SupportDocResult> {
  const config = getConfig();
  if (config.USE_MOCKS || !config.SUPPORT_DOCS_URL) {
    return { docs: await searchLocal(query, limit), provider: "local" };
  }

  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (config.SUPPORT_DOCS_TOKEN) {
    headers[config.SUPPORT_DOCS_AUTH_HEADER] =
      config.SUPPORT_DOCS_AUTH_HEADER.toLowerCase() === "authorization"
        ? `Bearer ${config.SUPPORT_DOCS_TOKEN}`
        : config.SUPPORT_DOCS_TOKEN;
  }

  try {
    const raw = await fetchJson<unknown>(
      config.SUPPORT_DOCS_URL,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ query, limit }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      "Vista Helper search",
    );
    return { docs: normalizeSupportDocs(raw).slice(0, limit), provider: "vista-helper" };
  } catch (err) {
    console.warn("Vista Helper search failed, using local docs:", err);
    return {
      docs: await searchLocal(query, limit),
      provider: "local",
      warning: `Vista Helper was unavailable, so local docs were used instead (${errorMessage(err)}).`,
    };
  }
}

async function searchLocal(query: string, limit: number): Promise<SupportDoc[]> {
  return (await searchHelpDocs(query, limit)).map((chunk) => ({
    title: chunk.heading,
    content: chunk.text,
    source: chunk.source,
  }));
}

/** "Exporting a grid (grid-export.md)" — how a doc is cited on a test case. */
export function docRefs(docs: readonly SupportDoc[]): string[] {
  return docs.map((d) => (d.source ? `${d.title} (${d.source})` : d.title));
}

// ---- Response normalisation (pure, unit-tested) --------------------------------

const LIST_KEYS = ["results", "documents", "docs", "sources", "chunks", "matches", "items", "data"];
const TEXT_KEYS = ["content", "text", "snippet", "body", "page_content", "pageContent", "chunk", "excerpt"];
const TITLE_KEYS = ["title", "name", "heading", "documentTitle"];
const SOURCE_KEYS = ["url", "source", "link", "href", "path"];
const ANSWER_KEYS = ["answer", "response", "output", "reply", "message"];

const clip = (s: string) => (s.length > MAX_DOC_CHARS ? `${s.slice(0, MAX_DOC_CHARS)}…` : s);

export function normalizeSupportDocs(raw: unknown): SupportDoc[] {
  if (typeof raw === "string") return raw.trim() ? [{ title: "Vista Helper", content: clip(raw.trim()) }] : [];
  if (Array.isArray(raw)) return raw.flatMap(toDoc);
  if (!isObject(raw)) return [];

  const docs: SupportDoc[] = [];
  const answer = firstString(raw, ANSWER_KEYS);
  if (answer) docs.push({ title: "Vista Helper answer", content: clip(answer) });

  for (const key of LIST_KEYS) {
    const value = raw[key];
    if (Array.isArray(value)) {
      docs.push(...value.flatMap(toDoc));
      break;
    }
    if (isObject(value)) {
      docs.push(...normalizeSupportDocs(value));
      break;
    }
  }

  return docs.length > 0 ? docs : toDoc(raw);
}

function toDoc(item: unknown): SupportDoc[] {
  if (typeof item === "string") return item.trim() ? [{ title: "Support doc", content: clip(item.trim()) }] : [];
  if (!isObject(item)) return [];

  const meta = isObject(item.metadata) ? item.metadata : {};
  const content = firstString(item, TEXT_KEYS);
  if (!content) return [];

  const doc: SupportDoc = {
    title: firstString(item, TITLE_KEYS) ?? firstString(meta, TITLE_KEYS) ?? "Support doc",
    content: clip(content),
  };
  const source = firstString(item, SOURCE_KEYS) ?? firstString(meta, SOURCE_KEYS);
  if (source) doc.source = source;
  return [doc];
}

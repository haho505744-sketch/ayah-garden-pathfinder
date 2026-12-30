import { readFileSync, existsSync } from "node:fs";
import { it, vi } from "vitest";
import { findHistoryChapters, findHistoryMentions, normalizeArabic } from "@/quran/lib/ask-illuminated";
import { readHistoryChapter } from "@/quran/lib/history-books";
const real = globalThis.fetch;
it("dbg", async () => {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (/^https?:/.test(url)) return real(input as never, init);
    const path = `public/${url.replace(/^\//, "")}`;
    return existsSync(path) ? new Response(readFileSync(path, "utf8"), { status: 200 }) : new Response("", { status: 404 });
  });
  for (const pair of (process.env.QS ?? "").split("@@")) {
    const [q, pattern] = pair.split("~");
    const titled = await findHistoryChapters(q!);
    const all = [...titled, ...(await findHistoryMentions(q!, titled))];
    console.log("\n#### Q:", q);
    for (const c of all) {
      const text = await readHistoryChapter(c);
      const hits = text.split(/\n+/).filter(p => new RegExp(pattern!).test(normalizeArabic(p)));
      console.log(`- [${c.book.id}] ${c.passage ? "(passage) " : ""}${c.title.slice(0, 70)} size=${c.size} end=${(c.end ?? 0) - c.start} read=${text.length} hits=${hits.length}`);
      for (const h of hits.slice(0, 2)) { const n = normalizeArabic(h); const at = n.search(new RegExp(pattern!)); console.log("     >", h.length, n.slice(Math.max(0, at - 150), at + 200)); }
    }
  }
}, 240000);

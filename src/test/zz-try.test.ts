import { readFileSync, existsSync } from "node:fs";
import { it, vi } from "vitest";
import { askIlluminated } from "@/quran/lib/ask-illuminated";
const real = globalThis.fetch;
const QS = (process.env.QS ?? "").split("|").filter(Boolean);
it("try", async () => {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (/^https?:/.test(url)) return real(input as never, init);
    const path = `public/${url.replace(/^\//, "")}`;
    return existsSync(path) ? new Response(readFileSync(path, "utf8"), { status: 200 }) : new Response("", { status: 404 });
  });
  for (const q of QS) {
    const t = Date.now();
    const r = await askIlluminated(q);
    console.log("\n#### Q:", q, `(${Date.now() - t}ms)`);
    console.log(r.ok ? r.answer.slice(0, 1100) : "FAIL " + r.error);
    if (r.ok) console.log("REFS:", r.references.map(x => x.label.slice(0, 60)).join(" || "));
  }
}, 240000);

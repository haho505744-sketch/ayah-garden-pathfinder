import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askIlluminated } from "@/quran/lib/ask-illuminated";
import { understandQuestion } from "@/quran/lib/illuminated-question";
import { correctSpelling, editDistance, matchBank, readBank } from "@/quran/lib/qa-bank";

const bank = readBank(JSON.parse(readFileSync("public/data/qa/index.json", "utf8")));
const best = (question: string) => matchBank(question, bank.entries)[0];

describe("question-and-answer bank", () => {
  it("finds the stored question that asks the same thing", () => {
    expect(best("ما هي أركان الإسلام الخمسة؟")?.entry.question).toBe("ما هي أركان الإسلام الخمسة؟");
    expect(best("ما هي أركان الإسلام الخمسة؟")?.direct).toBe(true);
    expect(best("هل بخاخ الربو يفطر الصائم")?.entry.question).toContain("بخاخ الربو");
  });

  it("understands the question in everyday dialect", () => {
    expect(understandQuestion("شو حكم الاغاني").search).toBe("ما حكم غناء");
    expect(understandQuestion("ينفع اصلي وانا نايم").kind).toBe("ruling");
    expect(best("هو بخاخ الربو بيفطر الصايم ولا لا")?.entry.question).toContain("بخاخ الربو");
  });

  it("finds the answer however the question is worded", () => {
    expect(best("مين اخترع التليفون")?.entry.question).toBe("من مخترع التليفون؟");
    expect(best("الجنة ليها كام باب")?.entry.question).toBe("كم عدد أبواب الجنة؟");
    expect(best("السورة اللي بتعدل تلت القرآن")?.entry.question).toContain("تعدل ثلث القرآن");
    expect(best("مين اللي قتل ناقة صالح")?.entry.question).toContain("قتل ناقة صالح");
  });

  it("does not answer about another event of the same name", () => {
    const found = matchBank("امتى حصلت غزوة بدر", bank.entries, 8).map((match) => match.entry.question);
    expect(found[0]).toBe("متى وقعت غزوة بدر الكبرى؟");
    expect(found).not.toContain("متى كانت غزوة بدر الثانية؟");
  });

  it("does not answer a question the bank has nothing about", () => {
    expect(matchBank("كيف أصلح محرك الطائرة بالموجات فوق الصوتية", bank.entries)).toEqual([]);
  });
});

describe("slips of the keyboard", () => {
  it("counts one edit for a changed, missing, added or swapped letter", () => {
    expect(editDistance("الصلاه", "الصلاه", 1)).toBe(0);
    expect(editDistance("الصلاه", "الصلا", 1)).toBe(1);
    expect(editDistance("الوضوء", "الوضؤء", 1)).toBe(1);
    expect(editDistance("الزكاه", "الزاكه", 1)).toBe(1);
    expect(editDistance("الزكاه", "الحج", 1)).toBe(2);
  });

  it("reads a mistyped word as the nearest known word and leaves known words alone", () => {
    expect(correctSpelling("ما حكم الزكااااة", bank)).toBe("ما حكم الزكاه");
    expect(correctSpelling("ما هي اركان الاسللام", bank)).toBe("ما هي اركان الاسلام");
    expect(correctSpelling("هل بخاخ الربو يفطر الصائم", bank)).toBe("هل بخاخ الربو يفطر الصائم");
  });

  it("never rewrites a name or a word the other texts know", () => {
    expect(correctSpelling("من هو طارق بن زيااد", bank)).toBe("من هو طارق بن زيااد");
    expect(correctSpelling("قصة بيبرس", bank, (word) => word === "بيبرس")).toBe("قصة بيبرس");
  });
});

describe("answering from the bank", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = /data\/qa\/[\w-]+\.json$/.exec(String(input))?.[0];
      if (!path) throw new Error("offline");
      return new Response(readFileSync(`public/${path}`, "utf8"), { status: 200 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("answers with the bank's own words and names the book, even with a typing slip", async () => {
    const result = await askIlluminated("ما هي اركان الاسللام الخمسة");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answer).toContain("شهادة أن لا إله إلا الله");
    expect(result.answer).toContain("الموسوعة الشاملة في الفقه والشريعة الإسلامية");
    expect(result.answer).toContain("قرأتُ سؤالك هكذا");
    expect(result.references[0]?.id).toMatch(/^qa:\d+$/);
  });

  it("quotes an answer from the newly supplied contest encyclopedia", async () => {
    const result = await askIlluminated("بم تسمى سورة طه؟");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answer).toContain("سورة الكليم");
    expect(result.references.some(ref => ref.label.includes("موسوعة المسابقات"))).toBe(true);
  });
});

describe("the owner's sira summary", () => {
  const SIRA = "السيرة النبوية ومواقف الصحابة";
  const cases: [string, string][] = [
    ["النبي اتولد امتى", "متى ولد النبي ﷺ؟"],
    ["امتى حصلت غزوة بدر", "متى وقعت غزوة بدر الكبرى؟"],
    ["مين صاحب فكرة حفر الخندق", "من صاحب فكرة حفر الخندق؟"],
    ["مين اول واحد اسلم من الصبيان", "من أول من أسلم من الصبيان؟"],
    ["فين ماتت ام النبي", "أين توفيت أم النبي ﷺ؟"],
    ["مين اللي نام في سرير النبي ليلة الهجره", "من نام في فراش النبي ﷺ ليلة الهجرة؟"],
    ["امتى فتحوا مكة", "متى كان فتح مكة؟"],
    ["ايه اللي حصل في صلح الحديبية", "ماذا حدث في صلح الحديبية؟"],
    ["كام واحد استشهد في غزوة احد", "كم عدد شهداء المسلمين في غزوة أحد؟"],
  ];
  it.each(cases)("answers «%s» from it", (asked, stored) => {
    const match = best(asked);
    expect(match?.entry.source).toContain(SIRA);
    expect(match?.entry.question).toBe(stored);
    expect(match?.direct).toBe(true);
  });
  it.each([
    ["مين اللي اتهز لموته عرش الرحمن", "سعد بن معاذ"],
    ["مين اللي ادن فوق الكعبة", "بلال بن رباح"],
    ["الرسول مات وهو عنده كام سنة", "63"],
  ])("understands «%s»", async (asked, told) => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = /data\/qa\/[\w-]+\.json$/.exec(String(input))?.[0];
      if (!path) throw new Error("offline");
      return new Response(readFileSync(`public/${path}`, "utf8"), { status: 200 });
    }));
    const result = await askIlluminated(asked);
    vi.unstubAllGlobals();
    expect(result.ok && result.answer).toContain(told);
  });
  it("does not answer about a namesake's son or brother", () => {
    expect(matchBank("من قتل علي بن أبي طالب", bank.entries, 5).map((match) => match.entry.question).join(" ")).not.toContain("جعفر");
  });
  it("keeps every stage, battle and companion of the summary", () => {
    const own = bank.entries.filter((entry) => entry.source.includes(SIRA));
    expect(own.filter((entry) => entry.section === "جدول الغزوات والأحداث الكبرى")).toHaveLength(14);
    expect(own.filter((entry) => entry.section === "مواقف الصحابة")).toHaveLength(12);
    expect(own.filter((entry) => entry.section.startsWith("المرحلة")).length).toBe(30);
  });
});

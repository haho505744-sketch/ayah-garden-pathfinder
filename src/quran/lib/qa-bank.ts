/**
 * The question-and-answer bank of the Illuminated Book: the owner's collections of
 * questions on the Quran, tafsir and fiqh (`public/data/qa`, built by
 * `scripts/build-qa-bank.py`). The app searches the list of questions, then opens the one
 * small file that holds the answer. Also reads a question typed with slips of the keyboard.
 */
import { normalizeArabic, pickExcerpts, stem, type CorpusEntry } from "./ask-illuminated";
import { hasAnswerCue, isSpokenWord, understandQuestion, type QuestionFocus, type QuestionKind } from "./illuminated-question";
import { meaningOf, meaningsOf, readable, type Meaning, isListedWord } from "./question-words";
import { TOPICS } from "./illuminated-topics";

/** `f`: the sources that give rulings. `k`: the telling words of each answer, so a fact is found even when no stored question asks for it. */
type BankFile = { s: string[]; f?: number[]; t: string[]; q: string[]; k?: string[]; m: [number, number, number, number][] };
export type BankEntry = { id: number; question: string; source: string; sourceIndex: number; fiqh: boolean; section: string; file: number; at: number; keywords: string };
export type Bank = { entries: BankEntry[]; vocabulary: Map<string, number>; stems: Set<string> };
/** `direct`: the stored question asks the same thing. Otherwise it only covers the subject. */
export type BankMatch = { entry: BankEntry; forward: number; reverse: number; direct: boolean };


export function readBank(file: BankFile): Bank {
  const vocabulary = new Map<string, number>();
  const stems = new Set<string>();
  const count = (text: string) => {
    for (const word of text.split(" ")) {
      if (word.length < 2) continue;
      vocabulary.set(word, (vocabulary.get(word) ?? 0) + 1);
      stems.add(stem(word));
    }
  };
  const fiqh = new Set(file.f ?? [2, 3]);
  const entries = file.q.map((question, id): BankEntry => {
    const [sourceIndex = 0, sectionIndex = 0, chunk = 0, at = 0] = file.m[id] ?? [];
    const section = file.t[sectionIndex] ?? "";
    const norm = normalizeArabic(question);
    count(norm);
    return { id, question, source: file.s[sourceIndex] ?? "", sourceIndex, fiqh: fiqh.has(sourceIndex), section, file: chunk, at, keywords: file.k?.[id] ?? "" };
  });
  for (const section of file.t) count(normalizeArabic(section));
  // The subject list is trusted vocabulary too.
  for (const topic of TOPICS) for (const word of topic.ar) { vocabulary.set(word, (vocabulary.get(word) ?? 0) + 3); stems.add(word); }
  return { entries, vocabulary, stems };
}

let bank: Promise<Bank> | null = null;
export function loadBank(): Promise<Bank> {
  bank ??= fetch(`${import.meta.env.BASE_URL}data/qa/index.json`).then(async (response) => {
    if (!response.ok) throw new Error("bank unavailable");
    return readBank((await response.json()) as BankFile);
  }).catch((error: unknown) => {
    bank = null;
    throw error;
  });
  return bank;
}

const answerFiles = new Map<number, Promise<string[]>>();
export async function readBankAnswer(entry: BankEntry): Promise<string> {
  let file = answerFiles.get(entry.file);
  if (!file) {
    file = fetch(`${import.meta.env.BASE_URL}data/qa/a-${entry.file}.json`).then(async (response) => (response.ok ? ((await response.json()) as string[]) : Promise.reject(new Error("answers unavailable"))));
    answerFiles.set(entry.file, file);
    file.catch(() => answerFiles.delete(entry.file));
  }
  return (await file)[entry.at] ?? "";
}

/** Words that turn a question into another one: the first is not the last, the longest is not the shortest. */
const DECISIVE = new Set(["اول", "اخر", "طويل", "قصير", "كبير", "صغير", "اكثر", "اقل", "افضل", "اسرع", "ابعد", "اقرب", "اعلي", "ثاني", "ثالث", "رابع", "خامس"]);
/** Words that only say what sort of thing is asked about; the books may leave them out. */
const OPTIONAL = new Set(["قوم", "سنه", "يوم", "قائد", "مسلم", "اسلم", "صحابي", "خليفه", "شخص", "دوله", "مدينه", "عالم", "وقت", "اسلامي", "حدث"]);
/** What a word is worth when it is found in the question itself, its chapter, or only in the answer. */
const IN_QUESTION = 1;
const IN_SECTION = 0.7;
const IN_ANSWER = 0.75;
/** Another form of the same root is a little less certain than the word itself. */
const OTHER_FORM = 0.85;
/** Entries compared closely after the quick search. */
const COMPARED = 250;
/** Books of running text: their headings are not questions. */
const PROSE = new Set([1, 5, 6]);

type Posting = { ids: number[]; worth: number[] };
type BankIndex = { words: Map<string, Posting>; roots: Map<string, Posting>; asked: (Meaning[] | undefined)[] };
const indexes = new WeakMap<BankEntry[], BankIndex>();

/** Lists, for every word and root, the entries that hold it. Built once, with the first question. */
function indexOf(entries: BankEntry[]): BankIndex {
  const ready = indexes.get(entries);
  if (ready) return ready;
  const words = new Map<string, Posting>();
  const roots = new Map<string, Posting>();
  const put = (map: Map<string, Posting>, key: string, row: number, worth: number) => {
    let posting = map.get(key);
    if (!posting) map.set(key, posting = { ids: [], worth: [] });
    // Parts are read best first, so the first mention of a word in an entry is the one that counts.
    if (posting.ids[posting.ids.length - 1] === row) return;
    posting.ids.push(row);
    posting.worth.push(worth);
  };
  entries.forEach((entry, row) => {
    for (const [text, worth] of [[entry.question, IN_QUESTION], [entry.section, IN_SECTION], [entry.keywords, IN_ANSWER]] as const) {
      if (!text) continue;
      for (const { word, root, alt } of meaningsOf(text)) {
        put(words, word, row, worth);
        put(roots, root, row, worth);
        if (alt) put(roots, alt, row, worth);
      }
    }
  });
  const index: BankIndex = { words, roots, asked: [] };
  indexes.set(entries, index);
  return index;
}

type Aim = QuestionFocus | "why" | null;
/** What a question asks to be told, so "when" is not answered by "who". */
function aimOf(question: string): Aim {
  const { focus, search } = understandQuestion(normalizeArabic(readable(question)));
  if (/(?:^| )(?:لماذا|سبب|اسباب|الحكمه|عله)(?= |$)/.test(search)) return "why";
  // "سيف الله المسلول مين؟", "... فمن هم؟": the asking word may come last.
  return focus ?? (/ ف?من(?: (?:هو|هي|هم|هما))?$/.test(search) ? "who" : null);
}

const NUMBER = /[0-9\u0660-\u0669\u06F0-\u06F9]|(?:^| )[وب]?(?:ال)?(?:واحد|مره|مرتين|اثن|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر|مئ|مائ|الف)/;
/** True when a text tells the sort of thing asked for: a number for "how many", a reason for "why"... */
function tells(aim: Aim, text: string): boolean {
  const norm = normalizeArabic(text);
  if (aim === "count") return NUMBER.test(norm);
  if (aim === "when") return NUMBER.test(norm) || hasAnswerCue(norm, "when");
  return aim === "why" ? hasAnswerCue(norm, "why") : true;
}

/** Words of a long text must meet within this many words for it to speak of the question. */
const NEAR = 15;
function speaksOf(asked: Meaning[], text: string): boolean {
  const last = asked.map(() => -Infinity);
  const needed = asked.length - Math.floor(asked.length / 5);
  return normalizeArabic(text).split(" ").some((word, at) => {
    const meaning = meaningOf(word);
    if (!meaning) return false;
    asked.forEach(({ root }, i) => { if (root === meaning.root || root === meaning.alt) last[i] = at; });
    return last.filter((seen) => at - seen <= NEAR).length >= needed;
  });
}

/**
 * Stored questions that answer the question, best first, however it is worded. Every word
 * weighs by how rare it is. A stored question is a direct answer when it speaks of all
 * that was asked, asks about little else, and wants the same thing told (a time, a person,
 * a number...). One whose answer holds the asked words is kept as a related passage.
 */
export function matchBank(question: string, entries: BankEntry[], limit = 3, kind: QuestionKind = understandQuestion(normalizeArabic(readable(question))).kind): BankMatch[] {
  const index = indexOf(entries);
  const count = (root: string) => index.roots.get(root)?.ids.length ?? 0;
  const asked = meaningsOf(readable(question), true).map((meaning) => (meaning.alt && count(meaning.alt) > 3 * count(meaning.root) ? { word: meaning.alt, root: meaning.alt } : meaning));
  if (!asked.length) return [];
  const rarity = ({ word, root }: Meaning) => (OPTIONAL.has(word) ? 0.4 : 1) * Math.log(1 + entries.length / (1 + count(root)));
  const total = asked.reduce((sum, meaning) => sum + rarity(meaning), 0);
  const scores = new Map<number, number>();
  const held = new Map<number, number>();
  // A short question must be met in full; a longer one may hold a word the books put otherwise.
  const essential = asked.filter(({ word }) => !OPTIONAL.has(word));
  const required = new Set(essential.length ? essential : asked);
  const needed = required.size - Math.floor(required.size / 5);
  const inQuestion = new Map<number, number>();
  for (const meaning of asked) {
    const weight = rarity(meaning);
    const hits = new Map<number, number>();
    for (const [posting, factor] of [[index.roots.get(meaning.root), OTHER_FORM], [index.words.get(meaning.word), 1]] as const) {
      posting?.ids.forEach((row, i) => hits.set(row, Math.max(hits.get(row) ?? 0, (posting.worth[i] ?? 0) * factor)));
    }
    for (const [row, worth] of hits) {
      scores.set(row, (scores.get(row) ?? 0) + worth * weight);
      if (required.has(meaning) && worth !== IN_SECTION && worth !== IN_SECTION * OTHER_FORM) held.set(row, (held.get(row) ?? 0) + 1);
      if (worth >= IN_QUESTION * OTHER_FORM) inQuestion.set(row, (inQuestion.get(row) ?? 0) + weight);
    }
  }
  const aim = aimOf(question);
  const decisive = asked.filter(({ word }) => DECISIVE.has(word));
  const words = new Set(asked.map(({ word }) => word));
  const roots = new Set(asked.map(({ root }) => root));
  const sonsOf = (text: string) => Array.from(normalizeArabic(text).matchAll(/(?:^| )(\S{3,}) (?:بن|ابن|بنت) /g), (match) => (match[1] ?? "").replace(/^[وفبلك](?=.{3})/, ""));
  const sons = sonsOf(readable(question));
  const found: (BankMatch & { score: number })[] = [];
  for (const [row, sum] of Array.from(scores).sort((a, b) => b[1] - a[1]).slice(0, COMPARED)) {
    const entry = entries[row];
    const forward = sum / total;
    if (!entry || forward < 0.55 || (held.get(row) ?? 0) < needed) continue;
    const own = index.asked[row] ??= meaningsOf(entry.question);
    // "علي بن أبي طالب" asked about: an entry on "جعفر بن أبي طالب" shares only the father's name.
    if (sons.length) {
      const theirs = sonsOf(entry.question);
      if (theirs.length && !theirs.some((name) => sons.includes(name)) && !sons.some((name) => normalizeArabic(entry.question).split(" ").includes(name))) continue;
    }
    if (decisive.some(({ word }) => !own.some((meaning) => meaning.word === word))) continue;
    let ownTotal = 0;
    let shared = 0;
    for (const meaning of own) {
      const weight = rarity(meaning);
      ownTotal += weight;
      if (words.has(meaning.word)) shared += weight;
      else if (roots.has(meaning.root) || (meaning.alt && roots.has(meaning.alt))) shared += weight * OTHER_FORM;
    }
    const reverse = ownTotal ? shared / ownTotal : 0;
    const spoken = (inQuestion.get(row) ?? 0) / total;
    const other = aimOf(entry.question);
    const sameAim = aim === other || (aim === "yesno" && (!!other || kind === "ruling"));
    const extra = own.some(({ word }) => DECISIVE.has(word) && !words.has(word));
    // "غزوة بدر الثانية" is another event than "غزوة بدر": it is no answer, not even a related one.
    if (extra) continue;
    // "ماذا حدث في غزوة بدر؟" tells the story: it is not the answer to "when", "where" or "how many".
    const clash = !sameAim && !!aim && (!!other || aim === "why" || /^ماذا /.test(entry.question));
    const score = forward * 0.6 + reverse * 0.4 + (sameAim ? 0.08 : clash ? -0.2 : 0);
    const direct = !clash && ((spoken >= 0.8 && reverse >= 0.5) || (spoken >= 0.6 && forward >= 0.68 && reverse >= 0.68));
    // A long fiqh question that mentions the words of a history question is not about it.
    const about = (reverse >= 0.45 && own.length >= 2) || (PROSE.has(entry.sourceIndex) && (spoken >= 0.4 || asked.length >= 3))
      || (spoken >= 0.95 && (asked.length >= 3 || own.length <= 6 || (!!aim && sameAim)))
      // A short answer that itself names what was asked about.
      || (forward - spoken >= 0.3 && entry.keywords.split(" ").length <= 6);
    const related = forward >= 0.7 && asked.length >= 2 && about && (!entry.fiqh || kind !== "story");
    if (direct || related) found.push({ entry, forward, reverse, direct, score });
  }
  found.sort((a, b) => Number(b.direct) - Number(a.direct) || b.score - a.score || a.entry.question.length - b.entry.question.length);
  // Next to a stored question that asks the very same thing, looser ones only distract.
  const floor = (found[0]?.score ?? 0) * (found[0]?.direct ? 0.85 : 0.75);
  const seen = new Set<string>();
  return found.filter((match) => {
    const key = normalizeArabic(match.entry.question);
    if (match.score < floor || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit).map(({ entry, forward, reverse, direct }) => ({ entry, forward, reverse, direct }));
}

/** Edits (a letter changed, dropped, added, or two swapped) between two words, stopping past `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let least = i;
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, (before[j - 2] ?? 0) + 1);
      current[j] = cost;
      least = Math.min(least, cost);
    }
    if (least > max) return max + 1;
    before = previous;
    previous = current;
  }
  return previous[b.length] ?? max + 1;
}

const NAME_PARTS = new Set(["بن", "ابن", "ابو", "ابي", "ابا", "ام", "عبد", "بنت"]);
/** A word must appear this often in the bank to be offered as the intended word. */
const TRUSTED_COUNT = 3;

/**
 * Rewrites the words of a question that no reference knows (a slipped key, a doubled or
 * missing letter, "صلااااة") as the nearest known word. Known words, names and short words
 * are never touched. `isKnown` tells whether the app's other texts hold the word.
 */
export function correctSpelling(question: string, known: Pick<Bank, "vocabulary" | "stems">, isKnown: (word: string) => boolean = () => false): string {
  const tokens = question.split(/(\s+)/);
  const plain = tokens.map((token) => normalizeArabic(token));
  return tokens.map((token, i) => {
    const word = plain[i] ?? "";
    if (word.length < 4 || word.includes(" ") || /[0-9]/.test(word)) return token;
    const fine = (w: string) => known.vocabulary.has(w) || known.stems.has(stem(w)) || isSpokenWord(w) || isListedWord(w) || isKnown(w);
    if (fine(word)) return token;
    // Part of a name ("فلان بن فلان") is left as written.
    if (NAME_PARTS.has(plain[i - 2] ?? "") || NAME_PARTS.has(plain[i + 2] ?? "")) return token;
    const squeezed = word.replace(/(.)\1{2,}/g, "$1");
    if (squeezed !== word && fine(squeezed)) return squeezed;
    const reach = squeezed.length >= 8 ? 2 : 1;
    let best = "";
    let bestDistance = reach + 1;
    let bestCount = 0;
    for (const [candidate, count] of known.vocabulary) {
      if (count < TRUSTED_COUNT || Math.abs(candidate.length - squeezed.length) > reach) continue;
      const distance = editDistance(squeezed, candidate, reach);
      if (distance < bestDistance || (distance === bestDistance && count > bestCount)) {
        best = candidate;
        bestDistance = distance;
        bestCount = count;
      }
    }
    return best && bestDistance <= reach ? best : token;
  }).join("");
}

const LONG_ANSWER = 900;
/** Matches opened and checked before the best three are quoted. */
const CHECKED = 8;
const KEPT_REFERENCE = 6000;
const label = (entry: BankEntry) => (entry.section ? `${entry.source} — ${entry.section}` : entry.source);
const shorten = (text: string, most: number) => (text.length > most ? `${text.slice(0, most).trim()}…` : text);

export type BankAnswer = { direct: string; related: string; references: CorpusEntry[] };

/** The bank's part of an answer: the direct answer in its own words, then related passages, each with its book. */
export async function answerFromBank(question: string, entries: BankEntry[], kind?: QuestionKind): Promise<BankAnswer | null> {
  const matches = matchBank(question, entries, CHECKED, kind);
  if (!matches.length) return null;
  const aim = aimOf(question);
  const asked = meaningsOf(readable(question), true);
  const read = (await Promise.all(matches.map(async (match) => ({ match, text: (await readBankAnswer(match.entry).catch(() => "")).trim() }))))
    // A related passage is quoted only when its own words do speak of the question and tell what was asked for.
    .filter(({ match, text }) => text && (match.direct ? aim === aimOf(match.entry.question) || tells(aim, text) : tells(aim, text) && (text.length < 400 || speaksOf(asked, `${match.entry.question} ${text}`))))
    .slice(0, 3);
  if (!read.length) return null;
  const quote = (text: string) => (text.length > LONG_ANSWER ? pickExcerpts(text, question, 3, 500).join("\n\n…\n\n") : text);
  const block = ({ match, text }: (typeof read)[number]) => `**«${shorten(match.entry.question, 220)}»**\n\n${quote(text)} *(${label(match.entry)})* [qa:${match.entry.id}]`;
  const direct = read.filter((item) => item.match.direct);
  const related = read.filter((item) => !item.match.direct);
  return {
    direct: direct.map(block).join("\n\n"),
    related: related.map(block).join("\n\n"),
    references: read.map(({ match, text }) => ({ id: `qa:${match.entry.id}`, label: label(match.entry), text: `${match.entry.question}\n\n${shorten(text, KEPT_REFERENCE)}` })),
  };
}

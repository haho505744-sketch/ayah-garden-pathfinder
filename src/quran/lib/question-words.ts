/**
 * The words of a question reduced to what they mean, for matching it with the stored
 * questions whatever its dialect, word order or word forms: "مين اللي اخترع التليفون"
 * and "من مخترع الهاتف؟" come out as the same words.
 */
import { stem, normalizeArabic } from "./ask-illuminated";
import { retrievalWording } from "./illuminated-question";

/** Words that shape a question without saying what it is about. */
const EMPTY = new Set((
  "ما من في عن علي الي هل كيف لماذا متي اين هو هي هم هن ان او ثم هذا هذه ذلك تلك التي الذي الذين اللذان اللذين اللاتي مع كان كانت كانوا يكون تكون قد لقد لا لم لن بل بين عند " +
  "ماهو ماهي ماذا اي ايا بم بماذا مم مما ممن لمن بمن فيم اريد اعرف افهم اخبرني حدثني عرفني قل قولي احكي يوجد هناك موضوع بخصوص نبذه معلومات ممكن سوال اسال عندي تقول وضح اذكر " +
  "بالتفصيل باختصار ارجو رجاء طيب يا شيء هكذا لان انا انت نحن اني لي لو اذا حين عندما اثناء خلال هنا كده كدا هيك دا ده دي دول ديه بقي يعني طب بس كمان برضه برضو جدا اصلا " +
  "فيه فيها به بها له لها لهم عليه عليها منه منها الواحد واحده الحاجات الاشياء اشياء حاجات بتاع بتاعت بتاعه حق مال تبع صلي وسلم رضي عنه عنها عنهما واحد وهو وهي سبحانه تعالي السلام عليهم " +
  "الله لله ربنا كم كام قد قعد ذو ذا ذي ذات و ف ب ك ل ليس غير نعم ولا ام الان مثل بالاسم باسم بهذا الاسم هكذا يا شيخ حضرتك تكرما الحكم حكم يجوز تجوز جائز يجب يلزم معني المقصود المراد تعريف مفهوم " +
  "عدد سبب اسباب كيفيه طريقه سمحت اسالك اللى الي ايش شنو وش مره مرات ليها ليهم عندها عنده عندهم بتاعها"
).split(" ").map(normalizeArabic));

/** Words that say the same thing, each group under its first word. Normalized; written without "ال". */
const SAME: string[][] = [
  ["نبي", "رسول", "مرسل"], ["انبياء", "رسل", "نبيين"], ["سنه", "عام"], ["معركه", "غزوه", "موقعه", "حرب"], ["دخان", "سجائر", "سيجاره", "تدخين", "سجاير", "سجاره", "دخن", "يدخن"],
  ["ناقض", "ينقض", "نقض", "تنقض", "نواقض", "مبطل", "مبطلات", "يبطل", "تبطل", "بطل", "بطلان", "مفسد", "مفسدات", "يفسد", "تفسد", "فسد", "يخرب"],
  ["صيام", "صوم", "صائم", "يصوم", "صايم", "تصوم", "صام"], ["افطار", "فطر", "يفطر", "افطر", "مفطرات", "مفطر", "تفطر", "يفطرون"],
  ["صلاه", "يصلي", "صلوات", "اصلي", "مصلي", "تصلي"], ["زكاه", "يزكي", "زكوات"], ["وضوء", "يتوضا", "اتوضا", "توضا", "متوضي"],
  ["هاتف", "تليفون", "تلفون", "موبايل", "جوال"], ["تلفاز", "تليفزيون", "تلفزيون"], ["سياره", "عربيه"], ["طائره", "طياره"],
  ["اخترع", "مخترع", "اختراع", "ابتكر", "مبتكر"], ["اكتشف", "مكتشف", "اكتشاف"], ["ولد", "مولد", "ميلاد", "اتولد", "ولاده", "مولود", "انولد"], ["ابن", "ابناء", "اولاد", "بنون", "عيال"],
  ["موت", "مات", "توفي", "وفاه", "ماتت", "يموت", "توفيت", "موته", "لموته", "وفاته", "موتها", "وفاتها", "اتوفي", "اتوفت"], ["اذان", "اذن", "ادن", "يوذن", "موذن", "ياذن", "اذنوا"], ["قتل", "قاتل", "مقتل", "قتله", "اغتال", "اغتيال", "يقتل"], ["دفن", "قبر", "مدفون", "يدفن", "اندفن", "مدفن"],
  ["زوجه", "زوجات", "امراه", "مرات", "زوجته"], ["نساء", "ستات", "نسوان", "حريم"], ["رجال", "رجاله", "رجل", "راجل"], ["صبيان", "اطفال", "صغار", "غلمان", "طفل", "صبي"],
  ["بلع", "ابتلع", "التقم", "بلعه", "ابتلعه", "التقمه"], ["لقب", "ملقب", "يلقب", "لقبه", "تلقب"], ["سمي", "تسمي", "يسمي", "سميت", "اتسمي", "اتسمت", "تسميه", "اسم", "اسماء", "مسمي", "تسمت"],
  ["طويل", "اطول"], ["قصير", "اقصر"], ["كبير", "اكبر", "اعظم"], ["صغير", "اصغر"], ["اول", "اولي", "اوائل"], ["اخر", "اخير", "اخيره"],
  ["بدا", "تبدا", "يبدا", "افتتح", "افتتحت", "ابتدا"], ["بسمله", "البسمله", "تسميه"], ["كلام", "كلم", "كلمه", "كليم", "تكلم"], ["قائد", "قاد", "قياده"],
  ["فتح", "فاتح", "يفتح", "فتحوا", "فتحت", "اتفتحت"], ["اهتز", "اتهز", "يهتز", "اهتزت"], ["شهيد", "شهداء", "استشهد", "استشهدوا", "استشهاد", "اتشهد", "اتشهدوا"], ["فراش", "سرير"], ["بنا", "بني", "بناء", "باني", "يبني", "بنيا"], ["سفر", "مسافر", "يسافر", "سافر"], ["بحر", "بحار"], ["ماء", "مياه", "ميه", "مايه", "موي", "مويه"],
  ["ركعه", "ركعات", "ركعتين", "ركعتان"], ["شهر", "شهور", "اشهر"], ["حرم", "حرام", "محرم", "يحرم", "تحريم", "حلال", "يحل"], ["ميت", "جنازه", "جنائز", "اموات"],
  ["اسلم", "اسلام", "امن", "يسلم", "مسلم"], ["هجره", "هاجر", "يهاجر"], ["لبث", "مكث", "عاش", "ظل", "استمر"], ["عمر", "سن"], ["بيت", "منزل", "دار"], ["طبيب", "دكتور"],
  ["عاصمه", "عواصم"], ["دوله", "بلد", "بلاد", "دول"], ["مستحق", "يستحق", "مصارف", "تعطي", "تدفع", "يستحقون", "مستحقون", "تصرف", "يستحقوا", "اصناف", "يستحقها"],
  ["حدث", "وقع", "وقعت", "حصل", "حصلت", "حدثت", "جري", "صار", "صارت"], ["فرض", "فرضت", "شرع", "انفرض", "شرعت", "فرضيه", "اتفرض", "اتفرضت"], ["قران", "مصحف"], ["سجده", "سجدات", "سجود"],
  ["مريض", "مرض", "امراض"], ["نجوم", "نجم"], ["ملك", "ملوك", "حاكم"], ["عم", "عمه", "اعمام"], ["ارسل", "بعث", "مبعوث", "ارسله", "بعثه", "ارسلوا"], ["هلك", "اهلك", "هلاك", "عذب"], ["كتاب", "كتب", "مولف", "الف"],
  ["سعوديه", "المملكه"], ["كهرباء", "كهربائي", "كهربا"], ["مصباح", "لمبه"], ["ابو", "ابي", "ابا"], ["غسل", "اغتسال", "يغتسل", "استحمام"], ["مسح", "يمسح"], ["نوم", "نام", "ينام", "نائم"],
  ["باب", "ابواب", "بيبان"], ["ثلث", "تلت"], ["ثاني", "ثانيه", "تاني", "تانيه"], ["ثالث", "ثالثه", "تالت", "تالته"], ["رابع", "رابعه"], ["خامس", "خامسه"], ["عدل", "تعدل", "يعدل", "تساوي", "يساوي"],
  ["حائض", "حيض", "الدوره", "دوره"], ["دعاء", "يدعو", "ادعيه", "ادعو"], ["ثلاثه", "ثلاث"], ["اربعه", "اربع"], ["خمسه", "خمس"], ["عشره", "عشر"], ["سبعه", "سبع"],
];

/** Endings and attached particles off, vowels out: what the forms of one root share. */
function rootOf(base: string): string {
  // A place or an adjective ("القادسية") is not a form of its root ("القدس").
  if (base.length >= 6 && base.endsWith("يه")) return base;
  let t = base;
  if (t.length >= 5) t = t.replace(/[هت]$/, "");
  if (t.length >= 6) t = t.replace(/ان$/, "");
  const cut = (pattern: RegExp) => { const rest = t.replace(pattern, ""); if (rest.length >= 3) t = rest; };
  if (t.length >= 6) cut(/^(?:است|مست|يست|تست|نست)/);
  if (t.length >= 6) cut(/^مت/);
  if (t.length >= 5) cut(/^(?:يت|ات|تت|ان)/);
  if (t.length >= 4) cut(/^[مينتا]/);
  const bare = t[0] + t.slice(1).replace(/[اوي]/g, "");
  if (bare.length >= 3) t = bare;
  // "اختلف" and "خلف", "انتصر" and "نصر": the added ت of one verb form.
  if (t.length === 4 && t[1] === "ت") t = t[0] + t.slice(2);
  return t;
}

/** `alt`: the root without a first letter that may be an attached particle ("بسيف": "سيف"). */
export type Meaning = { word: string; root: string; alt?: string };
const CANON = new Map<string, string>();
for (const group of SAME.map((words) => words.map(normalizeArabic))) for (const word of group) for (const key of [word, stem(word)]) if (!CANON.has(key)) CANON.set(key, group[0] ?? word);
/** True for a word listed among the equivalents: an everyday form ("اتهز") is not a slip of the pen. */
export const isListedWord = (word: string) => CANON.has(word) || CANON.has(stem(word));
const EMPTY_STEMS = new Set(Array.from(EMPTY, stem).filter((word) => word.length < 3));
const known = new Map<string, Meaning | null>();

/** Particles and the everyday "ب" before a verb ("بيفطر") taken off, then the word every form of it shares. */
export function meaningOf(word: string): Meaning | null {
  const cached = known.get(word);
  if (cached !== undefined) return cached;
  let result: Meaning | null = null;
  if (word.length >= 2 && !EMPTY.has(word)) {
    const plain = word.replace(/^و?ال(?=...)/, "");
    const spoken = /^ب[يتن].../.test(plain) ? plain.slice(1) : plain;
    // "ما ينفعش"، "بيفطرش": the everyday negation ending.
    const verb = spoken.length >= 5 && spoken !== plain ? spoken.replace(/ش$/, "") : spoken;
    const base = stem(verb);
    const own = CANON.get(plain) ?? CANON.get(verb) ?? CANON.get(stem(word)) ?? CANON.get(base);
    const root = own ? own : rootOf(base);
    if (own || (base.length >= 2 && !EMPTY.has(base) && !EMPTY_STEMS.has(base))) result = { word: own ?? base, root };
    if (result && !own && /^[بلك]...$/.test(word)) {
      const rest = word.slice(1);
      result.alt = CANON.get(rest) ?? rootOf(rest);
    }
  }
  if (known.size > 60000) known.clear();
  known.set(word, result);
  return result;
}

/** The everyday "إيه" ("what") is written like "آية" once hamzas and dots are gone, so it is read before that. */
const EGYPTIAN_WHAT = /(^|\s)[إا]يه(?=[\s؟?.!،]|$)/g;
/** "قد إيه": how much. */
const HOW_MUCH = /(^|\s)[قأا]د\s+[إا]يه(?=[\s؟?.!،]|$)/g;
/** "بيشرب سجاير": smoking, not drinking. */
const SMOKES = /(?:^|\s)\S{0,3}شرب(?:ون|وا)?\s+(?=(?:ال)?(?:سجا|سيجا|دخان|شيش))/g;
export const readable = (question: string) => question.replace(HOW_MUCH, "$1كم").replace(EGYPTIAN_WHAT, "$1ما").replace(SMOKES, " ");

/** Each thing the question speaks about, once. */
export function meaningsOf(text: string, spoken = false): Meaning[] {
  const norm = normalizeArabic(text);
  const found = new Map<string, Meaning>();
  // Dialect words that already are a meaning here ("قتل", "صايم") keep it; the rest take their standard word.
  for (const word of norm.split(" ")) {
    const standard = spoken && !CANON.has(word) && !CANON.has(stem(word)) ? retrievalWording(word) : word;
    for (const part of standard.split(" ")) {
      const meaning = meaningOf(part);
      if (meaning && !found.has(meaning.word)) found.set(meaning.word, meaning);
    }
  }
  return Array.from(found.values());
}

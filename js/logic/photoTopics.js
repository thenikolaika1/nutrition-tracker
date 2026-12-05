// V63: which habit photo (assets/habit-photos/) suits a habit, chosen by
// the habit's NAME only — the name the user wrote. Nothing here suggests,
// creates or recommends habits: these lists only pick a picture.
//
// 30 topics -> 23 approved photos (f01…f24 without f23 for now), plus the
// universal f11 for names that match nothing. Topic order is the
// tie-breaker: from the specific to the general.
//
// The compact «Мои привычки» list and «Сегодня» keep their line icons from
// logic/habitIconTopics.js — this module affects photos only.
//
// Matching rules:
//  - the name is lower-cased, ё -> е, split into words on anything that is
//    not a letter or digit ("гель-лак" -> "гель лак");
//  - a keyword matches from the START of a word ("зуб" -> «зубы»), so
//    «маммолог» is not «мам…», «избегать» is not «бег», «вокзал» is not «зал»;
//    "=word" matches the whole word only («=вес» -> «вес», not «весна»);
//  - a keyword with spaces is a phrase: consecutive words, each matched as
//    above; a phrase weighs 2, a single word 1;
//  - a word right after «без», «не», «ни» is negated and ignored by single
//    keywords («Без телефона» is not the phone topic); phrases may include
//    the negation itself ("без телефон" -> the no-gadgets day);
//  - STRICT topics (check-ups, women's health, teeth, cocktails) win as soon
//    as one of their keywords matches; otherwise the highest score wins and
//    ties go to the earlier topic;
//  - `unless` words cancel a topic («капли в нос» is not a supplement).
//
// tests/habit-photos.test.mjs holds the 134-name corpus these rules pass.

export const PHOTO_TOPICS = [
  { id: "checkup", label: "Анализы и врачи", photo: "f10", strict: true, keywords: [
    "анализ", "диагност", "обследов", "чекап", "чек ап", "осмотр", "скрининг", "врач", "доктор", "терапевт",
    "=узи", "=мрт", "=кт", "флюорограф", "=крови", "=кровь", "давлени", "глюкоз", "холестерин", "гемоглобин",
    "кардиограм", "=экг", "гинеколог", "маммолог", "=фгдс", "гастроскоп", "колоноскоп", "эндокринолог",
    "биоимпеданс", "состав тела", "денситометр", "прием =у",
  ] },
  { id: "women", label: "Женское здоровье", photo: "f16", strict: true, keywords: [
    "женск", "менструал", "=цикл", "=цикла", "циклом", "критическ дн", "прокладк", "интимн", "менструальн чаш",
  ] },
  { id: "teeth", label: "Зубы", photo: "f13", strict: true, keywords: [
    "зуб", "стоматолог", "ирригатор", "флосс", "профгигиен", "полоскан", "гвоздик", "полост рта",
  ] },
  { id: "hair", label: "Волосы", photo: "f14", keywords: [
    "волос", "расчес", "аромарасчес", "причес", "шампун", "маск для волос", "кож голов", "мыть голов", "=голову",
  ] },
  { id: "skin", label: "Уход за кожей", photo: "f15", keywords: [
    "=кожа", "=кожи", "=коже", "кожей", "=лицо", "=лица", "=лицу", "лицом", "гидролат", "=крем", "=крема", "кремом", "=кремы", "умыв", "тоник",
    "маникюр", "гель лак", "ресниц", "космет", "маск", "уход за кож", "уход за лиц", "spf", "солнцезащит",
  ] },
  { id: "cocktail", label: "Коктейли и смузи", photo: "f24", strict: true, keywords: ["коктейл", "смузи", "коллаген", "протеин", "шейк", "блендер"] },
  { id: "drops", label: "Капли и жидкие добавки", photo: "f23", unless: ["=нос", "глаз", "ушн", "=уши", "=ухо", "горл"], keywords: [
    "капл", "капел", "пипетк", "флакон", "виоргон", "пептид", "жидк добавк", "биорегулятор",
  ] },
  { id: "vitamins", label: "Витамины и добавки", photo: "f21", keywords: [
    "витамин", "=бад", "=бады", "бадов", "добавк", "капсул", "омег", "магни", "минерал", "таблетк", "лекарств",
    "пробиотик", "мультивитамин",
  ] },
  { id: "aroma", label: "Ароматерапия", photo: "f22", keywords: ["аром", "диффузор", "эфирн", "doterra", "дотерр", "благовон"] },
  { id: "bath", label: "Баня и SPA", photo: "f17", keywords: [
    "=баня", "=бани", "=баню", "=баней", "банн", "саун", "хамам", "парилк", "=spa", "=спа", "кедров бочк",
    "фитобочк", "купел", "веник",
  ] },
  { id: "massage", label: "Массаж", photo: "f18", keywords: ["массаж", "самомассаж", "гуаш", "лимфодренаж"] },
  { id: "crafts", label: "Рукоделие и творчество", photo: "f19", keywords: [
    "рукодел", "вязан", "вязат", "=вяжу", "вышив", "=шить", "шитье", "=шью", "бисер", "макраме", "лепк", "лепит",
    "пряж", "рисов", "акварел", "творч", "поделк",
  ] },
  { id: "nature", label: "Природа и день без гаджетов", photo: "f20", keywords: [
    "босиком", "=роса", "=росе", "=росу", "по рос", "заземл", "без гаджет", "без телефон", "без соцсет",
    "без интернет", "без экран", "цифров детокс", "детокс от", "природ",
  ] },
  { id: "water", label: "Вода", photo: "f01", keywords: [
    "=вода", "=воду", "=воды", "=воде", "водой", "=пить", "гидратац", "стакан", "литр", "пихт", "минеральн вод",
  ] },
  { id: "sleep", label: "Сон", photo: "f03", keywords: ["=сон", "=сна", "=сну", "спать", "высып", "засып", "лечь", "отбой"] },
  { id: "meditation", label: "Медитация и спокойствие", photo: "f04", keywords: [
    "медитац", "медитир", "дыхани", "дыхательн", "осознанн", "майндфулн", "релакс", "покой", "спокой",
    "тишин", "уединен", "тревог", "тревож", "новост", "стресс", "аффирмац", "благодарн", "йог",
  ] },
  { id: "nutrition", label: "Питание", photo: "f02", keywords: [
    "питани", "диет", "овощ", "фрукт", "готовк", "кухн", "белок", "белк", "=жир", "=жиры", "жиров", "клетчат",
    "сладк", "сахар", "без сладк", "без сахар", "без фастфуд", "фастфуд", "пищев мусор", "пищев", "синтетич",
    "=еда", "=еды", "=еду", "едой", "не есть", "завтрак", "обед", "ужин", "перекус", "салат", "зелен", "рацион",
    "калори", "порци", "=суп", "=каша", "кашу",
  ] },
  { id: "reading", label: "Чтение", photo: "f07", keywords: ["книг", "чита", "почита", "прочита", "чтени", "роман", "рассказ", "классик", "стих"] },
  { id: "learning", label: "Обучение", photo: "f07", keywords: [
    "учеб", "учить", "изучен", "изуча", "курс", "язык", "английск", "испанск", "немецк", "французск", "китайск",
    "иностран", "урок", "обучени", "развити", "лекци", "подкаст", "аудиокниг", "диплом", "экзамен", "конспект",
    "лексик", "грамматик", "программирован", "навык", "семинар",
  ] },
  { id: "strength", label: "Силовые и зал", photo: "f05", keywords: [
    "отжиман", "гантел", "штанг", "силов", "качалк", "подтягив", "планк", "присед", "пресс", "выпад", "бурпи",
    "турник", "=зал", "спортзал", "тренажер", "фитнес", "трениров", "зарядк", "растяжк", "стретч", "пилатес",
  ] },
  { id: "walking", label: "Прогулки и шаги", photo: "f06", keywords: ["прогул", "=шаг", "шаги", "шагов", "ходьб", "пешком", "скандинав"] },
  { id: "sport", label: "Спорт на улице", photo: "f12", keywords: [
    "спорт", "=бег", "бегат", "бегаю", "=бежать", "пробеж", "кардио", "плаван", "бассейн", "велосип", "=велик",
    "=вело", "велотрен", "бокс", "единоборств", "футбол", "баскетбол", "теннис", "лыж", "коньк", "ролик",
    "самокат", "марафон", "кросс", "волейбол", "танц",
  ] },
  { id: "cleaning", label: "Уборка и эко-средства", photo: "f08", keywords: [
    "уборк", "убира", "пылесос", "чистот", "посуд", "стирк", "глажк", "эко средств", "экосредств",
    "бытов хими", "=мыть", "мытья",
  ] },
  { id: "home", label: "Дом и сад", photo: "f08", keywords: [
    "=дом", "=дома", "домашн", "=быт", "бытов", "поряд", "растен", "полив", "мусор", "ремонт", "огород", "=сад",
    "=саду", "садов", "хозяйств", "цвет",
  ] },
  { id: "finance", label: "Финансы", photo: "f09", keywords: [
    "деньг", "финанс", "бюджет", "накоплен", "трат", "инвестиц", "кредит", "экономи", "зарплат", "доход",
    "расход", "сбережен", "вклад", "акци", "бирж", "налог", "ипотек", "=долг", "долги", "долгов", "подушк",
  ] },
  { id: "mail", label: "Почта", photo: "f09", keywords: ["почт", "письм", "email", "=mail", "имейл"] },
  { id: "phone", label: "Звонки", photo: "f09", keywords: ["звон", "созвон", "позвон", "телефон", "видеозвон"] },
  { id: "relationships", label: "Семья и отношения", photo: "f06", keywords: [
    "=семья", "=семьи", "=семье", "семьей", "=семью", "семейн", "друз", "отношени", "партнер", "свидани",
    "родител", "детьми", "=детям", "=дети", "=детей", "ребен", "общени", "близк", "=муж", "=мужа", "мужем",
    "=мужу", "=жена", "=жене", "=женой", "=жену", "супруг", "=мама", "=маме", "=мамой", "=маму", "мамочк",
    "=папа", "=папе", "=папой", "=папу", "бабушк", "дедушк", "=брат", "брату", "сестр", "подруг", "коллег",
    "встреч", "навест", "обним", "атмосфер",
  ] },
  { id: "productivity", label: "Планирование", photo: "f09", keywords: [
    "продуктивн", "работ", "задач", "план", "дедлайн", "фокус", "список дел", "проект", "тайм менеджмент",
    "органайзер", "приоритет", "отчет", "расписан", "календар", "делеги", "митинг", "совещан", "дневник",
    "ежедневник",
  ] },
  { id: "health", label: "Здоровье", photo: "f10", keywords: [
    "здоров", "иммун", "пульс", "курен", "курить", "не кур", "сигарет", "алкогол", "без алкогол", "гигиен",
    "=вес", "=веса", "=весе", "взвеш", "похуд", "осанк",
  ] },
];

/** Universal picture for names that match nothing. */
export const UNIVERSAL_PHOTO = "f11";

/** Photos not generated yet, and the approved photo shown meanwhile. */
export const PHOTO_STAND_IN = { f23: "f22" };

const NEGATIONS = new Set(["без", "не", "ни"]);

export function nameWords(name) {
  return String(name || "").toLowerCase().replace(/ё/g, "е").split(/[^a-z0-9а-я]+/).filter(Boolean);
}

const compiled = PHOTO_TOPICS.map((t) => ({
  ...t,
  kws: t.keywords.map((k) => k.split(" ").map((p) => (p.startsWith("=") ? { exact: p.slice(1) } : { prefix: p }))),
  unlessKws: (t.unless || []).map((p) => (p.startsWith("=") ? { exact: p.slice(1) } : { prefix: p })),
}));
const hit = (w, t) => (t.exact ? w === t.exact : w.startsWith(t.prefix));

function scoreTopic(t, words, negated) {
  if (t.unlessKws.some((u) => words.some((w) => hit(w, u)))) return 0;
  let s = 0;
  for (const k of t.kws) {
    if (k.length === 1) {
      if (words.some((w, i) => !negated[i] && hit(w, k[0]))) s += 1;
    } else {
      for (let i = 0; i + k.length <= words.length; i++) {
        if (k.every((p, j) => hit(words[i + j], p))) { s += 2; break; }
      }
    }
  }
  return s;
}

/** Topic id for a habit name, or null (-> universal photo). */
export function photoTopicForName(name) {
  const words = nameWords(name);
  if (!words.length) return null;
  const negated = words.map((_, i) => i > 0 && NEGATIONS.has(words[i - 1]));
  let best = null;
  let bestScore = 0;
  for (const t of compiled) {
    const s = scoreTopic(t, words, negated);
    if (!s) continue;
    if (t.strict) return t.id;
    if (s > bestScore) { best = t; bestScore = s; }
  }
  return best ? best.id : null;
}

/** Photo id (f01…f24) for a habit name; never a photo that does not exist yet. */
export function photoForName(name) {
  const id = photoTopicForName(name);
  const photo = id ? compiled.find((t) => t.id === id).photo : UNIVERSAL_PHOTO;
  return PHOTO_STAND_IN[photo] || photo;
}

/** Every photo the app shows (23 approved: all topics' photos after the stand-in, plus the universal one). */
export const HABIT_PHOTO_IDS = [...new Set([...PHOTO_TOPICS.map((t) => PHOTO_STAND_IN[t.photo] || t.photo), UNIVERSAL_PHOTO])].sort();

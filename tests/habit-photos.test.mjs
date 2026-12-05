// V63: habit photos — 30 topics chosen by the habit's name, 23 approved
// photos (Ф-23 shows Ф-22 for now), the same files in both themes, cached
// for offline use. The corpus below is the approved list of 134 names: the
// nutritionist's 25 recommendations, the K-6 names, everyday habits and the
// traps the old substring matching fell into.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PHOTO_TOPICS, PHOTO_STAND_IN, UNIVERSAL_PHOTO, HABIT_PHOTO_IDS, photoTopicForName, photoForName } from "../js/logic/photoTopics.js";
import { HABIT_PHOTO_FILES, habitPhotoFile, habitPhotoHtml } from "../js/habitPhotos.js";
import { heroIllustrationForHabit } from "../js/illustrations.js";
import { HABIT_ICON_TOPICS, pickHabitIconTopic } from "../js/logic/habitIconTopics.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = [...sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

// [name, expected topic] — "null" means the universal photo.
const CORPUS = [
 // nutritionist list
 ["Сон 8–9 часов","sleep"],["Лечь спать до 23:00","sleep"],["10 000 шагов","walking"],["Сбалансированное питание","nutrition"],
 ["Выходной без гаджетов","nature"],["День без телефона","nature"],["Профгигиена зубов","teeth"],["Жевать гвоздику","teeth"],
 ["Полоскание кокосовым маслом","teeth"],["Гинеколог раз в год","checkup"],["УЗИ щитовидной железы","checkup"],["ФГДС","checkup"],
 ["Флюорография","checkup"],["Сдать анализы","checkup"],["Биоимпеданс","checkup"],["Маска для волос","hair"],["Аромарасчёсывание","hair"],
 ["Без пищевого мусора","nutrition"],["Без синтетической еды","nutrition"],["Живая вода с соком пихты","water"],["Утренний коктейль с коллагеном","cocktail"],
 ["Жиры и белок в каждом приёме","nutrition"],["Дыхательные практики","meditation"],["Эко-средства для мытья","cleaning"],
 ["Многоразовые прокладки","women"],["Свечи для женского здоровья","women"],["Спокойная атмосфера в семье","relationships"],
 ["Баня","bath"],["SPA","bath"],["Кедровая бочка","bath"],["Хамам","bath"],["Ходить по росе","nature"],["Бегать босиком по траве","nature"],
 ["Самомассаж живота","massage"],["Массаж","massage"],["Без гель-лака","skin"],["Гидролат для лица","skin"],["Не смотреть новости","meditation"],
 ["Снижать тревожность","meditation"],["Читать классику","reading"],["Английский язык","learning"],["Онлайн-курс","learning"],["Рукоделие","crafts"],
 // K-6
 ["Витамины утром","vitamins"],["Омега-3","vitamins"],["Магний перед сном","vitamins"],["БАДы по схеме","vitamins"],["Ароматерапия вечером","aroma"],
 ["Эфирное масло лаванды","aroma"],["Диффузор перед сном","aroma"],["Виоргон","drops"],["Капли утром","drops"],["Капли в нос","null"],
 ["Глазные капли","null"],["Смузи","cocktail"],["Витаминный коктейль","cocktail"],["Зелёный смузи на завтрак","cocktail"],
 // everyday
 ["Пить воду","water"],["2 литра воды","water"],["Стакан тёплой воды утром","water"],["Читать","reading"],["Почитать 20 страниц","reading"],
 ["Медитация","meditation"],["Отжимания","strength"],["Сон 8 часов","sleep"],["Прогулка","walking"],["Прогулка с детьми","walking"],
 ["Йога","meditation"],["Планка 1 минута","strength"],["Зарядка","strength"],["Тренировка в зале","strength"],["Зал","strength"],["Бег","sport"],
 ["Пробежка 5 км","sport"],["Велосипед","sport"],["Бассейн","sport"],["Танцы","sport"],["Уборка","cleaning"],["Помыть посуду","cleaning"],
 ["Полить цветы","home"],["Работа в саду","home"],["Бюджет","finance"],["Записывать траты","finance"],["Разобрать почту","mail"],
 ["Позвонить маме","phone"],["Обнять детей","relationships"],["Ужин всей семьёй","nutrition"],["План на день","productivity"],["Вести дневник","productivity"],
 ["Чистить зубы","teeth"],["Зубная нить","teeth"],["Стоматолог","teeth"],["Уход за кожей лица","skin"],["Крем SPF","skin"],["Умываться прохладной водой","skin"],
 ["Календарь цикла","women"],["Женское здоровье","women"],["Сауна","bath"],["Вязание","crafts"],["Вышивка с дочкой","crafts"],["Рисовать акварелью","crafts"],
 ["Измерять давление","checkup"],["Взвешиваться","health"],["Не курить","health"],["Без алкоголя","health"],["Без сладкого","nutrition"],["Без сахара","nutrition"],
 ["Не есть после 19","nutrition"],["Завтрак с белком","nutrition"],["Больше овощей","nutrition"],["Выпить таблетки","vitamins"],
 ["Шампунь без сульфатов","hair"],["Мыть голову","hair"],["Без соцсетей вечером","nature"],["Заземление","nature"],["Прогулка в лесу","walking"],
 // pitfalls
 ["Маммолог","checkup"],["Избегать сахара","nutrition"],["Вокзал","null"],["Просмотр фильма","null"],["Весёлая зарядка","strength"],
 ["Банан на перекус","nutrition"],["Быть добрее","null"],["Курсы вождения","learning"],["Долго не сидеть","null"],["Садиться прямо","null"],
 ["Семь тысяч шагов","walking"],["Мужские дела","null"],["Лицей","null"],["Масло в салат","nutrition"],["Кремовый суп","nutrition"],
 ["Гигиена сна","sleep"],["Ёга","null"],["",'null'],
];

test("the corpus: 134 names, each gets the expected topic", () => {
  assert.equal(CORPUS.length, 134);
  const wrong = CORPUS.filter(([name, topic]) => (photoTopicForName(name) ?? "null") !== topic)
    .map(([name, topic]) => `«${name}»: expected ${topic}, got ${photoTopicForName(name)}`);
  assert.deepEqual(wrong, []);
});

test("30 topics, unique ids and labels, every keyword list non-empty", () => {
  assert.equal(PHOTO_TOPICS.length, 30);
  assert.equal(new Set(PHOTO_TOPICS.map((t) => t.id)).size, 30);
  for (const t of PHOTO_TOPICS) {
    assert.ok(t.label && t.keywords.length > 0, t.id);
    assert.match(t.photo, /^f\d\d$/, t.id);
    for (const k of t.keywords) assert.equal(k, k.toLowerCase().replace(/ё/g, "е"), `${t.id}: keyword «${k}» must be normalised`);
  }
});

test("23 approved photos; Ф-23 temporarily shows Ф-22; unknown names get the universal Ф-11", () => {
  assert.equal(HABIT_PHOTO_IDS.length, 23);
  assert.ok(!HABIT_PHOTO_IDS.includes("f23"));
  assert.deepEqual(PHOTO_STAND_IN, { f23: "f22" });
  assert.equal(PHOTO_TOPICS.find((t) => t.id === "drops").photo, "f23");
  assert.equal(photoForName("Виоргон"), "f22");
  assert.equal(photoForName("Капли утром"), "f22");
  assert.equal(UNIVERSAL_PHOTO, "f11");
  for (const n of ["", "   ", null, undefined, "123", "Что-то своё", "Вокзал"]) assert.equal(photoForName(n), "f11", String(n));
});

test("every topic maps to its approved photo", () => {
  const expected = {
    checkup: "f10", women: "f16", teeth: "f13", hair: "f14", skin: "f15", cocktail: "f24", drops: "f23", vitamins: "f21",
    aroma: "f22", bath: "f17", massage: "f18", crafts: "f19", nature: "f20", water: "f01", sleep: "f03", meditation: "f04",
    nutrition: "f02", reading: "f07", learning: "f07", strength: "f05", walking: "f06", sport: "f12", cleaning: "f08",
    home: "f08", finance: "f09", mail: "f09", phone: "f09", relationships: "f06", productivity: "f09", health: "f10",
  };
  assert.deepEqual(Object.fromEntries(PHOTO_TOPICS.map((t) => [t.id, t.photo])), expected);
});

test("«Популярные привычки» keep their meaning", () => {
  const popular = { "Пить воду": "f01", "Читать": "f07", "Медитация": "f04", "Отжимания": "f05", "Сон 8 часов": "f03", "Прогулка": "f06" };
  for (const [name, photo] of Object.entries(popular)) assert.equal(photoForName(name), photo, name);
});

test("matching: word starts, whole short words, ё, case, hyphens, negations", () => {
  assert.equal(photoTopicForName("ЧИСТИТЬ ЗУБЫ"), "teeth");
  assert.equal(photoTopicForName("Аромарасчёсывание"), photoTopicForName("Аромарасчесывание"));
  assert.equal(photoTopicForName("Без гель-лака"), "skin");
  assert.equal(photoTopicForName("Маммолог"), "checkup"); // not «мама»
  assert.equal(photoTopicForName("Избегать сахара"), "nutrition"); // not «бег»
  assert.equal(photoTopicForName("Без телефона"), "nature"); // not «звонки»
  assert.equal(photoTopicForName("Позвонить по телефону"), "phone");
  assert.equal(photoTopicForName("Весна"), null); // not «вес»
  assert.equal(photoTopicForName("Капли в нос"), null); // medicine, not a supplement
  assert.equal(photoTopicForName("Женское здоровье"), "women"); // strict beats general health
});

test("photo files exist, are small JPEGs, and are all cached for offline use", () => {
  assert.equal(HABIT_PHOTO_FILES.length, 46);
  for (const f of HABIT_PHOTO_FILES) {
    assert.ok(existsSync(join(root, f)), f);
    const buf = readFileSync(join(root, f));
    assert.ok(buf[0] === 0xff && buf[1] === 0xd8, `${f} is not a JPEG`);
    assert.ok(statSync(join(root, f)).size < 120 * 1024, `${f} is too large`);
    assert.ok(shell.includes(f), `${f} is missing from APP_SHELL`);
  }
  // no stray files: every file in the folder is one the app can show
  const onDisk = readdirSync(join(root, "assets/habit-photos")).map((f) => `./assets/habit-photos/${f}`).sort();
  assert.deepEqual(onDisk, HABIT_PHOTO_FILES.slice().sort());
  assert.ok(shell.includes("./js/habitPhotos.js") && shell.includes("./js/logic/photoTopics.js"));
});

test("markup: one decorative <img> per photo, same file in both themes, real sizes", () => {
  const card = habitPhotoHtml("Пить воду", "card");
  assert.equal(card, '<img class="art art--photo" src="./assets/habit-photos/habit-f01-card.jpg" width="360" height="300" alt="" decoding="async" draggable="false" />');
  assert.match(habitPhotoHtml("Баня", "hero"), /habit-f17-hero\.jpg" width="720" height="450"/);
  assert.match(habitPhotoHtml("Баня"), /-hero\.jpg/, "hero by default");
  assert.doesNotMatch(card + habitPhotoHtml("Сон"), /theme|dark|light|https?:/);
  assert.equal(habitPhotoFile("f05", "card"), "./assets/habit-photos/habit-f05-card.jpg");
  // a habit name can never reach the markup (no escaping problem possible)
  assert.doesNotMatch(habitPhotoHtml('"><script>', "hero"), /script/);
  assert.equal(heroIllustrationForHabit({ name: "Вязание" }, "card"), habitPhotoHtml("Вязание", "card"));
  assert.equal(heroIllustrationForHabit(null), habitPhotoHtml("", "hero"));
});

test("line icons of «Мои привычки» / «Сегодня» are untouched", () => {
  assert.equal(HABIT_ICON_TOPICS.length, 18);
  assert.equal(pickHabitIconTopic("Пить воду"), "water");
  assert.equal(pickHabitIconTopic("Баня"), null);
});

/**
 * Телефон в руках проверки: нажать, прочитать экран, снять его, узнать, живо ли
 * приложение. Общее у обхода (android-walk.mjs) и слежения (android-track.mjs).
 *
 * Говорит с телефоном через adb: эмулятор и сервер поднимает
 * .github/workflows/android.yml, оба скрипта зовутся «<роль> <папка>».
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const APP = "com.warehousepro.agent";
export const [ROLE = "ceo", OUT = "android-walk"] = process.argv.slice(2);

// Учётные записи засева (db/seed.ts сервера): база живёт один прогон.
export const EMAIL = { ceo: "ceo@demo-uz.uz", operator: "operator1@demo-uz.uz", supervisor: "supervisor@demo-uz.uz", agent: "agent-urgench@demo-uz.uz", merchandiser: "merch1@demo-uz.uz", courier: "courier1@demo-uz.uz" }[ROLE];
const PASSWORD = "password123";
if (!EMAIL) throw new Error(`Нет такой роли в засеве: ${ROLE}`);

const PERMISSIONS = ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "CAMERA", "POST_NOTIFICATIONS", "READ_MEDIA_IMAGES"];

const dir = join(OUT, ROLE);
mkdirSync(dir, { recursive: true });
export const sleep = ms => new Promise(done => setTimeout(done, ms));
export const adb = (...args) => execFileSync("adb", args, { maxBuffer: 64e6, timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
export const shell = line => { try { return adb("shell", line).toString().replace(/\r/g, ""); } catch (e) { return String(e.stdout ?? ""); } };

let shots = 0;
let steps = 0;
let pid = "";
export const troubles = [];
export const say = line => { console.log(line); appendFileSync(join(dir, "steps.txt"), line + "\n"); };
/** Отчёт системы рядом со снимками: причину ищут по нему, второй раз телефон не поднять. */
export const keep = (file, text) => writeFileSync(join(dir, file), text);

// ── Что на экране ──────────────────────────────────────────────────────

const plain = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function parse(xml) {
  const open = [];
  const all = [];
  for (const m of xml.matchAll(/<node ([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === "</node>") { open.pop(); continue; }
    const attr = k => plain((m[1].match(new RegExp(`(?:^| )${k}="([^"]*)"`)) ?? [])[1] ?? "");
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (attr("bounds").match(/-?\d+/g) ?? []).map(Number);
    const node = { text: attr("text"), desc: attr("content-desc"), id: attr("resource-id"), cls: attr("class"), pkg: attr("package"), press: attr("clickable") === "true" && attr("enabled") === "true", picked: attr("selected") === "true", focused: attr("focused") === "true", x: (x1 + x2) / 2, y: (y1 + y2) / 2, top: y1, w: x2 - x1, h: y2 - y1, words: [] };
    if (node.text || node.desc) for (const up of open) up.words.push(node.text || node.desc);
    all.push(node);
    if (!m[2]) open.push(node);
  }
  return all;
}

/** «Pixel Launcher не отвечает»: занят эмулятор, а не приложение, и чужое окно закрывает наше. «Подождать» его возвращает — закрываем. */
const othersWindow = ui => ui.some(n => /Warehouse Pro/.test(n.text)) ? null : ui.find(n => n.id === "android:id/aerr_close") ?? ui.find(n => n.id === "android:id/aerr_wait");

/** Снимок дерева. Пока крутится загрузка, система отвечает «не могу дождаться покоя» — спрашиваем ещё. */
export async function screen(pause = 900, tries = 5) {
  for (let i = 0; i < tries; i++) {
    await sleep(pause);
    const xml = shell("uiautomator dump /sdcard/walk.xml >/dev/null 2>&1; cat /sdcard/walk.xml; rm -f /sdcard/walk.xml");
    if (!xml.includes("<hierarchy")) continue;
    const ui = parse(xml);
    const other = othersWindow(ui);
    if (!other) return ui;
    say(`  ? ${ui.find(n => n.text)?.text}`);
    shell(`input tap ${Math.round(other.x)} ${Math.round(other.y)}`);
  }
  return [];
}

// Экран поуже задают поверх настоящего («Override size»): верна последняя строка.
export const [width, height] = (shell("wm size").match(/\d+x\d+/g)?.pop() ?? "1080x2340").split("x").map(Number);
export const name = n => (n.desc || n.text || n.words.slice(0, 2).join(" · ") || n.id || "без подписи").slice(0, 60);
/** Строки одного списка — одно и то же нажатие: «shop-row-12» и «shop-row-15». */
export const kind = n => (n.id || name(n)).replace(/\d+/g, "#");
export const words = ui => ui.filter(n => n.text && n.pkg === APP).map(n => n.text.replace(/[\d\s.,:%]+/g, "")).filter(Boolean);
export const ours = ui => ui.some(n => n.pkg === APP);

let barTop;
/**
 * Панель вкладок: самый нижний ряд из трёх и больше кнопок одной высоты, где одна
 * выбрана. Без выбранной — только на том же месте: «Позвонить · Заказ · Маршрут»
 * на карточке магазина — тоже ряд, и обход принимал его за вкладки.
 */
export function tabsOf(ui) {
  const low = ui.filter(n => n.press && n.pkg === APP && n.top > height * 0.78 && n.h < height * 0.14 && n.w < width * 0.45);
  const rows = low.map(n => low.filter(o => Math.abs(o.top - n.top) < 4)).filter(row => row.length >= 3);
  const bar = rows.filter(row => row.some(n => n.picked) || Math.abs(row[0].top - barTop) < 4).sort((a, b) => b[0].top - a[0].top)[0] ?? [];
  if (bar.length) barTop ??= bar[0].top;
  return bar.sort((a, b) => a.x - b.x);
}

/**
 * Слои: сколько открыто шторок и что лежит в верхней. Подложка шторки закрывает
 * весь экран: нажатие на то, что под ней, только закрыло бы её.
 */
export function layers(ui) {
  const lids = ui.flatMap((n, i) => (n.press && /^(Закрыть|Yopish)$/.test(n.desc) && n.w > width * 0.9 && n.h > height * 0.5 ? [i] : []));
  return { depth: lids.length, top: ui.slice((lids.at(-1) ?? -1) + 1) };
}

/** Закрыть шторки. «Назад» не помог — она ждёт ответа: последняя кнопка в ней «Отмена», «Понятно» или «Продолжить». */
export async function uncover(ui) {
  for (let i = 0; i < 5 && layers(ui).depth > 0; i++) {
    const { depth } = layers(ui);
    hideKeyboard();
    back();
    ui = await screen(600);
    const last = layers(ui).depth < depth ? null : layers(ui).top.filter(n => n.press && n.pkg === APP).at(-1);
    if (last) { press(last); ui = await screen(600); }
  }
  return ui;
}

/** Который это экран: открытая вкладка и заголовок. Переключатель и шторка меняют остальное, но не их. */
export const place = ui => `${tabsOf(ui).findIndex(n => n.picked)} ${words(ui)[0] ?? ""}`;

// ── Что с приложением ──────────────────────────────────────────────────

export function shot(path) {
  const file = `${String(++shots).padStart(3, "0")}-${path.join(" - ").replace(/[^\p{L}\p{N} -]+/gu, "").slice(0, 90).trim()}.png`;
  try { writeFileSync(join(dir, file), adb("exec-out", "screencap", "-p")); } catch { /* снимок — не проверка */ }
}

/**
 * Не сползло ли окно. Телефон занят, приложение не успевает убрать заставку, и
 * Android убирает её сам, а своё движение иногда бросает на полпути: всё стоит
 * ниже на 20 dp, и нажатия приходятся мимо. Видно это по чёрной полосе сверху
 * и по движению, с которого не снято само окно. В списке слоёв искать нельзя: там
 * остаток движения живёт и без окна, и обход закрывал исправное приложение.
 */
function slipped() {
  const own = shell("dumpsys window windows").split(/\n(?=\s*Window #\d+ )/).filter(w => w.trim().split("\n", 1)[0].includes(` ${APP}/`));
  const signs = own.some(w => w.includes("mAnimationType=starting_reveal")) ? ["движение заставки не закончено"] : [];
  try {
    const wide = adb("exec-out", "screencap | head -c 16").readUInt32LE(0);
    const rows = adb("exec-out", `screencap | head -c ${16 + wide * 4 * 90}`).subarray(16);
    const black = row => [0.2, 0.5, 0.8].every(part => { const at = (row * wide + Math.round(wide * part)) * 4; return rows[at] + rows[at + 1] + rows[at + 2] < 12; });
    if (black(3) && black(12) && !black(88)) signs.push("сверху чёрная полоса");
  } catch { /* снимка нет — судим по первому признаку */ }
  return signs.join(", ");
}

let starts = 0;
let slips = 0;
/** Сколько раз приложение не успело забрать заставку за отведённые системой две секунды. */
const late = new Set();

/** Окно открылось: встало ли на место. Сползло — записать, что о нём знает система. */
async function landed() {
  await sleep(4000);
  let slip = slipped();
  for (let i = 0; i < 3 && slip; i++) { await sleep(2000); slip = slipped(); }
  for (const line of shell("logcat -d -v time -s ActivityTaskManager:W").split("\n")) if (/splash screen timeout/i.test(line)) late.add(line);
  if (!slip) return true;
  slips++;
  say(`  ? окно сползло (${slip})`);
  shot(["окно сползло"]);
  keep(`slip-${slips}.txt`, `${slip}\n\n${shell("dumpsys SurfaceFlinger --list")}\n\n${shell("dumpsys window windows")}\n\n${shell("logcat -d -v time -t 1500 *:W")}`);
  return false;
}

export const start = async () => {
  for (let go = 1; go <= 3; go++) {
    starts++;
    shell(`am start -n ${APP}/.MainActivity`);
    // После третьего раза оставляем как есть: закрытое отсюда никто бы уже не открыл.
    if ((await landed()) || go === 3) break;
    // Свернуть и вернуться — слежение при этом живо; не помогло — закрываем совсем.
    shell(go === 1 ? "input keyevent 3" : `am force-stop ${APP}`);
    await sleep(1500);
  }
  pid = shell(`pidof ${APP}`).trim();
};

/** Чьё окно сверху: у чужого приложения — камеры, карты — и дерево экрана своё. */
export const front = () => (shell("dumpsys activity activities").match(/ResumedActivity[:=] ?ActivityRecord\{\S+ u\d+ ([\w.]+)\//) ?? [])[1] ?? "";

/**
 * Журнал падений, если в нём мы: Java подписывается «Process: …», движок и
 * библиотеки — «>>> … <<<». Камера эмулятора падает и сама — это не наша беда.
 */
const crashed = () => {
  const log = shell("logcat -d -b crash -v brief -t 200").trim();
  return log.includes(`Process: ${APP},`) || log.includes(`>>> ${APP} <<<`) ? log : "";
};

/**
 * Приложение закрыл и открыл сам телефон (вернулся из камеры). Окно у него новое и
 * сползти может, как при запуске. false — упало, едва открывшись: после падения оно
 * открывается на «Главной» нарочно, и ждать от него прежнего места нельзя.
 */
export async function again() {
  const returned = () => front() === APP && (pid = shell(`pidof ${APP}`).trim());
  for (let i = 0; i < 20 && !returned(); i++) await sleep(1000);
  if (!returned()) {
    // Упала камера или упали мы — телефон в обоих случаях остаётся на рабочем столе, и приложение открывает человек.
    const log = crashed();
    if (log) { trouble("приложение упало, открываясь после камеры", ["камера"], log); shell("logcat -b crash -c"); }
    else say("  ? телефон сам не вернулся, открываем приложение");
    await start();
    return !log;
  }
  if (await landed()) return true;
  shell("input keyevent 3");
  await sleep(1500);
  await start();
  return true;
}

/** Телефону не хватило памяти — он закрывает приложение, которого не видно. */
export async function phoneCloses() {
  const was = shell(`pidof ${APP}`).trim();
  shell(`am kill ${APP}`);
  await sleep(1000);
  if (shell(`pidof ${APP}`).trim() === was) shell(`su 0 kill -9 ${was}`);
  await sleep(1000);
  if (shell(`pidof ${APP}`).trim() === was) throw new Error("приложение не закрылось — проверять нечего");
}

/**
 * Что у телефона внутри, когда приложение не отвечает. Дерево uiautomator
 * молчит о прозрачном и уехавшем за край, а оно и ловит нажатия; потоки
 * показывают, не завис ли сам JavaScript.
 */
export function inside(file) {
  keep(`${file}-views.txt`, shell("dumpsys activity top"));
  keep(`${file}-threads.txt`, shell(`su 0 debuggerd -b ${shell(`pidof ${APP}`).trim()}`));
  keep(`${file}-log.txt`, shell("logcat -d -v time *:W | tail -n 3000"));
}

/**
 * Почему приложения больше нет. О падении есть журнал падений; закрыла его сама
 * система — он пуст, а причина только в её событиях. Чаще всего это зависание: окна
 * «не отвечает» на время проверки выключены (android.yml), а без окна Android такое
 * приложение закрывает сам и молча.
 */
function fate() {
  const events = shell("logcat -d -b events -v time -s am_anr am_kill am_proc_died am_crash").split("\n").filter(line => line.includes(`,${pid},`));
  const hung = events.some(line => line.includes("am_anr"));
  // С Android 11 система помнит причину и сама; рядом с приложением там и движок карт.
  const exits = shell(`dumpsys activity exit-info ${APP}`).split("ApplicationExitInfo #").slice(1, 4).map(record => record.replace(/\s+/g, " "));
  // Чем было занято окно в эту минуту: его поток — в беду, весь отчёт — рядом.
  const report = hung ? shell("su 0 sh -c 'cat /data/anr/$(ls -t /data/anr | head -n 1)'").split(`----- pid ${pid} at `)[1]?.split(`----- end ${pid} -----`)[0] ?? "" : "";
  if (report) keep(`trouble-${troubles.length + 1}-hung.txt`, report);
  const why = [shell("logcat -d -b crash -v brief -t 120"), events.join("\n"), exits.join("\n"), report.match(/^"main" [\s\S]*?\n\n/m)?.[0] ?? ""];
  return { hung, why: why.map(part => part.trim()).filter(Boolean).join("\n\n") || shell("logcat -d -v brief *:E | tail -n 200") };
}

export const alive = () => shell("echo жив").includes("жив");

export function trouble(what, path, log) {
  // Молчит сам эмулятор: приложение тут ни при чём, и спрашивать больше некого.
  const dead = !alive();
  if (dead) [what, log] = ["эмулятор перестал отвечать", "Не отвечает сама машина с телефоном: эту проверку надо повторить."];
  const where = path.join(" → ");
  troubles.push(`${what}: ${where}`);
  writeFileSync(join(dir, `trouble-${troubles.length}.txt`), `${what}\n${where}\n\n${log}`);
  inside(`trouble-${troubles.length}`);
  // Пометка видна на странице прогона всем, а журнал — только вошедшим.
  console.log(`::error title=${ROLE}: ${what}::${`${where}%0A${log.slice(0, 2600)}`.replace(/\r?\n/g, "%0A")}`);
  say(`!!! ${what}: ${where}`);
  if (dead) finish(false);
}

/** Живо ли. Закрылось — записать отчёт системы и открыть заново. */
export async function fell(path, ui) {
  const now = shell(`pidof ${APP}`).trim();
  if (now && now === pid) {
    if (ui?.some(n => /Warehouse Pro.*(isn.t responding|не отвечает)/i.test(n.text))) { trouble("приложение зависло", path, shell("logcat -d -v brief -t 200 ActivityManager:E *:S")); shot([...path, "зависло"]); shell(`am force-stop ${APP}`); await start(); return true; }
    if (ui?.some(n => /^(Произошла ошибка|Xatolik yuz berdi)$/.test(n.text))) { trouble("экран ошибки", path, ui.map(n => n.text).filter(Boolean).join("\n")); shot([...path, "ошибка"]); await start(); return true; }
    return false;
  }
  await sleep(1500);
  const { hung, why } = fate();
  trouble(hung ? "приложение зависло, и телефон его закрыл" : "приложение закрылось", path, why);
  shell("logcat -b crash -c");
  await start();
  return true;
}

export const press = n => { steps++; shell(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`); };
export const back = () => shell("input keyevent 4");
export const keyboard = () => shell("dumpsys input_method | grep mInputShown").includes("mInputShown=true");
/** Клавиатура закрывает нижнюю половину экрана: нажатия ушли бы в неё. */
export const hideKeyboard = () => { if (keyboard()) back(); };
/** Показывает ли её этот телефон вообще: узнаём на входе. С подключёнными клавишами её не бывает. */
export const phoneKeyboard = { shown: false };
export const isField = n => n.cls.endsWith("EditText");
/** Где она начинается: ниже касание достанется ей. Не сказала система — берём с запасом. */
export function keyboardTop() {
  const top = Math.min(...[...shell("dumpsys window InputMethod | grep 'touchable region'").matchAll(/\(\d+,(\d+),\d+,\d+\)/g)].map(m => Number(m[1])));
  return top > height * 0.3 && top < height ? top : Math.round(height * 0.55);
}

/**
 * Клавиатура есть, а поля под неё нет: шаг или шторка ушли, она осталась — поверх
 * «Подтвердить заказ». Уходит она не мигом, поэтому спрашиваем трижды.
 */
export async function orphan(path) {
  let ui = [];
  for (let i = 0; i < 3; i++) {
    if (!keyboard()) return false;
    ui = await screen(700);
    if (!ours(ui) || ui.some(n => n.focused && isField(n))) return false;
  }
  shot([...path, "клавиатура"]);
  trouble("клавиатура осталась без поля", path, ui.map(n => n.text).filter(Boolean).join("\n"));
  hideKeyboard();
  return true;
}

/** По метке из кода экрана: номер в конце у каждой строки свой. */
export const byId = id => n => (id instanceof RegExp ? id.test(n.id) : n.id === id);
export const says = words => n => [n.desc, n.text, ...n.words].some(w => w.includes(words));

/** Дождаться на экране нужного. Не дождались — null, и вызвавший решает, беда ли это. */
export async function see(find, seconds = 20) {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const found = (await screen(600)).find(find);
    if (found || Date.now() > until) return found ?? null;
  }
}

/** Нажать нужное. Нет его — дальше по этому пути идти незачем. */
export async function tap(what, find, seconds) {
  const node = await see(n => n.press && find(n), seconds);
  if (!node) throw new Error(`на экране нет «${what}»`);
  press(node);
}

/** Долистать до нужного: то, что за краем экрана, дерево не показывает. */
export async function reach(what, find, way = "down") {
  const [from, to] = way === "down" ? [0.7, 0.4] : [0.4, 0.7];
  for (let i = 0; i < 8; i++) {
    const node = (await screen(700)).find(n => n.press && n.h > 40 && find(n));
    if (node) return node;
    shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * from)} ${Math.round(width / 2)} ${Math.round(height * to)} 400`);
  }
  throw new Error(`на экране нет «${what}»`);
}

/**
 * Нажать, когда на экране клавиатура или плашка внизу (over — её кнопка). Что они
 * закрыли, человеку не нажать: касание досталось бы им. На телефоне 360×800 так и
 * было — «1 товар → Далее» ложилась на «− 1 +». Поэтому закрытое — беда, а дальше
 * идём, как человек: двигаем список, и клавиатура уходит.
 */
export async function pressOver(what, find, over = () => false) {
  await see(n => n.press && find(n));
  const rows = await settled(n => (n.press && find(n)) || over(n));
  let node = rows.find(n => n.press && find(n));
  const bar = rows.find(over), edge = keyboard() ? keyboardTop() : height;
  // Кнопка плашки ниже её самой: края — ещё по пятой части кнопки.
  const lid = node && (node.y + node.h / 2 >= edge ? "клавиатура"
    : bar && node.y > bar.top - bar.h * 0.2 && node.y < bar.top + bar.h * 1.2 ? "плашка внизу" : "");
  if (lid) {
    shot([what, "закрыто"]);
    trouble(`«${what}» не нажать: закрыла ${lid}`, [what], `кнопка: ${Math.round(node.top)}…${Math.round(node.top + node.h)}, плашка: ${bar ? Math.round(bar.top) : "нет"}, клавиатура: ${edge < height ? edge : "нет"}`);
    const x = Math.round(width / 2), from = Math.round(Math.min(edge, height * 0.75) - 60);
    shell(`input swipe ${x} ${from} ${x} ${Math.round(from - height * 0.12)} 300`);
    await sleep(800);
    hideKeyboard();
    node = (await settled(n => n.press && find(n)))[0];
  }
  if (!node) throw new Error(`на экране нет «${what}»`);
  press(node);
  return node;
}

/**
 * Рывок пальцем, доли высоты. По самому краю, мимо строк: занятый телефон теряет
 * середину рывка, остаётся касание — и на Android 9 оно открыло «Маршрут», а с ним
 * чужие карты.
 */
export function flick(from, to, ms) {
  const x = Math.round(width * 0.02);
  shell(`input swipe ${x} ${Math.round(height * from)} ${x} ${Math.round(height * to)} ${ms}`);
}

/** Длинный список — до конца и обратно, рывками, как листает палец. */
export function roll() {
  for (const [from, to] of [[0.72, 0.32], [0.32, 0.72]]) for (let i = 0; i < 14; i++) flick(from, to, 120);
}

/** Дождаться, пока строки встанут: касание по едущему списку его только останавливает. */
export async function settled(find) {
  let rows = [];
  for (let i = 0, was = ""; i < 10; i++) {
    rows = (await screen()).filter(find);
    const now = rows.map(n => `${n.id} ${n.y}`).join();
    if (now && now === was) break;
    was = now;
  }
  return rows;
}

/**
 * Нажать одну из строк списка (all), когда они встали, и дождаться того, что за ней
 * (next). Строки переставились в тот же миг — приложение такое касание не засчитывает,
 * и человек нажимает ещё раз; своя уехала с экрана — на другую. А стояли на месте, и
 * ничего не открылось — беда: люди так и говорили, «не нажимается».
 */
export async function pressRow(what, all, next, choose = rows => rows[0]) {
  const spots = rows => rows.map(n => `${n.id} ${n.y}`), where = rows => spots(rows).join();
  let row = null, before = [];
  for (let i = 0; i < 3; i++) {
    const rows = await settled(all);
    // Соседи на прежних местах, а своей нет — её убрало само касание: брать другую нельзя.
    const stood = spots(rows).some(s => before.includes(s));
    const now = (row && rows.find(n => n.id === row.id)) ?? (stood ? null : choose(rows));
    if (!now) break;
    row = now;
    before = spots(rows);
    press(row);
    if (await see(next, 15)) return row;
    const left = (await screen()).filter(all);
    // Списка на экране уже нет — касание засчитано, а то, что за ним, ещё открывается.
    if (left.length === 0 && await see(next, 15)) return row;
    const moved = where(left) !== where(rows);
    say(`  ? «${what}»: ${moved ? "строки переставились" : "касание не сработало"}, нажимаем ещё раз`);
    if (!moved) trouble("касание по строке не сработало", [what], where(rows));
  }
  throw new Error(row ? `«${what}» нажали, а дальше не пошло` : `на экране нет «${what}»`);
}

// ── Вход ───────────────────────────────────────────────────────────────

const fields = ui => ui.filter(isField);

/** Экран входа. Первый запуск на занятой машине долгий, а не открылось вовсе — зовём ещё раз, как человек. */
async function greeting() {
  let ui = [];
  for (let i = 1; i <= 60; i++) {
    ui = await screen();
    if (fields(ui).length >= 2) return ui;
    if (i % 20 === 0) { shot(["экран входа не открылся"]); shell(`am force-stop ${APP}`); await start(); }
  }
  trouble("экран входа не открылся", ["вход"], ui.map(n => n.text).filter(Boolean).join("\n") || shell("logcat -d -v brief -t 200 *:E"));
  return null;
}

/** Набрать почту и пароль. Клавиатура сдвигает форму, и нажатие попадает в соседнее поле, — поэтому смотрим, что набралось. */
async function fillIn() {
  for (let go = 1; go <= 4; go++) {
    for (const [i, text] of [[0, EMAIL], [1, PASSWORD]]) {
      const at = fields(await screen(700))[i];
      if (!at) break;
      press(at);
      await sleep(900);
      if (go === 1 && i === 0) {
        phoneKeyboard.shown = keyboard();
        say(phoneKeyboard.shown ? `  клавиатура: с ${keyboardTop()} из ${height}` : "  ? клавиатуры система не показывает: зависшую здесь не поймать");
      }
      shell(`input keyevent 123 ${"67 ".repeat(at.text.length + 2)}`);
      shell(`input text ${text}`);
      // У прежней версии она закрывает поле пароля, и пароль уходил в почту.
      if (i === 0) hideKeyboard();
    }
    const [mail, pass] = fields(await screen(700));
    if (mail?.text === EMAIL && pass?.text.length === PASSWORD.length) return true;
    say("  ? набралось не туда, ещё раз");
  }
  return false;
}

export async function signIn() {
  shell("logcat -b crash -c");
  shell(`pm clear ${APP}`);
  for (const p of PERMISSIONS) shell(`pm grant ${APP} android.permission.${p}`);
  await start();
  let ui = await greeting();
  if (!ui) return null;
  shot(["вход"]);
  // Язык выбирают до входа: дальше все экраны на нём.
  if (process.env.SPEAK) { const lang = ui.find(byId(`login-lang-${process.env.SPEAK}`)); if (lang) { press(lang); await sleep(1500); } }
  if (await fillIn()) shell("input keyevent 66");
  for (let i = 0; i < 25; i++) { ui = await screen(); if (tabsOf(ui).length >= 3) return ui; }
  shot(["не вошли"]);
  trouble("вход не прошёл", ["вход"], ui.map(n => n.text).filter(Boolean).join("\n"));
  return null;
}

/** Итог последней строкой и код выхода: беды — красный прогон. mayFall — роняли нарочно. */
export function finish(passed, mayFall = false) {
  console.log("::endgroup::");
  // Упало, пока обход смотрел в другую сторону: на экране следа нет, а человек это увидел бы.
  const log = mayFall ? "" : crashed();
  if (log) trouble("приложение падало, и обход этого не заметил", ["итог"], log);
  say(`Роль ${ROLE}: экранов снято ${shots}, нажатий ${steps}, бед ${troubles.length}`);
  say(`Открывали ${starts} раз; заставку убирал сам Android: ${late.size}; окно сползало: ${slips}`);
  for (const t of troubles) say(`  - ${t}`);
  process.exit(troubles.length > 0 || !passed ? 1 : 0);
}

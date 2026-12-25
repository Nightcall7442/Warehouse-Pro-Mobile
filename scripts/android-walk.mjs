#!/usr/bin/env node
/**
 * Обход приложения на настоящем Android: войти ролью, открыть всё, до чего
 * можно дойти пальцем, и после каждого нажатия спросить, живо ли приложение.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * «APK выкидывает директора»: вкладка «Заказы» закрывала приложение целиком, а
 * все проверки были зелёные. Они идут в браузере, а ломалось то, что есть
 * только у телефона, — отсечение строк списка. Такое видно единственным
 * способом: поставить APK на Android и нажимать.
 *
 *   node scripts/android-walk.mjs <роль> <папка для снимков>
 *
 * Нужны: включённый эмулятор с установленным приложением и сервер с засевом на
 * порту 3100 (adb reverse tcp:3100 tcp:3100). Поднимает всё это
 * .github/workflows/android.yml.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const APP = "com.warehousepro.agent";
const [ROLE = "ceo", OUT = "android-walk"] = process.argv.slice(2);
const MINUTES = Number(process.env.MINUTES ?? 18);
/** Сколько кнопок нажать на экране: вкладка, открытый с неё экран, экран с него. */
const PRESSES = [26, 10, 4];

// Учётные записи засева (db/seed.ts сервера): база живёт один прогон.
const EMAIL = { ceo: "ceo@demo-uz.uz", operator: "operator1@demo-uz.uz", supervisor: "supervisor@demo-uz.uz", agent: "agent-urgench@demo-uz.uz", merchandiser: "merch1@demo-uz.uz", courier: "courier1@demo-uz.uz" }[ROLE];
const PASSWORD = "password123";
if (!EMAIL) throw new Error(`Нет такой роли в засеве: ${ROLE}`);

const PERMISSIONS = ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "CAMERA", "POST_NOTIFICATIONS", "READ_MEDIA_IMAGES"];
/** Выход из учётной записи закончил бы обход. */
const LEAVE_ALONE = /sign-out/;

const dir = join(OUT, ROLE);
mkdirSync(dir, { recursive: true });
const until = Date.now() + MINUTES * 60_000;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const adb = (...args) => execFileSync("adb", args, { maxBuffer: 64e6, timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
const shell = line => { try { return adb("shell", line).toString().replace(/\r/g, ""); } catch (e) { return String(e.stdout ?? ""); } };

let shots = 0;
let steps = 0;
let pid = "";
const troubles = [];
const say = line => { console.log(line); appendFileSync(join(dir, "steps.txt"), line + "\n"); };

// ── Что на экране ──────────────────────────────────────────────────────

const plain = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function parse(xml) {
  const open = [];
  const all = [];
  for (const m of xml.matchAll(/<node ([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === "</node>") { open.pop(); continue; }
    const attr = k => plain((m[1].match(new RegExp(`(?:^| )${k}="([^"]*)"`)) ?? [])[1] ?? "");
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (attr("bounds").match(/-?\d+/g) ?? []).map(Number);
    const node = { text: attr("text"), desc: attr("content-desc"), id: attr("resource-id"), cls: attr("class"), pkg: attr("package"), press: attr("clickable") === "true" && attr("enabled") === "true", picked: attr("selected") === "true", x: (x1 + x2) / 2, y: (y1 + y2) / 2, top: y1, w: x2 - x1, h: y2 - y1, words: [] };
    if (node.text || node.desc) for (const up of open) up.words.push(node.text || node.desc);
    all.push(node);
    if (!m[2]) open.push(node);
  }
  return all;
}

/** Снимок дерева. Пока крутится загрузка, система отвечает «не могу дождаться покоя» — спрашиваем ещё. */
async function screen(pause = 900) {
  for (let i = 0; i < 5; i++) {
    await sleep(pause);
    const xml = shell("uiautomator dump /sdcard/walk.xml >/dev/null 2>&1; cat /sdcard/walk.xml; rm -f /sdcard/walk.xml");
    if (xml.includes("<hierarchy")) return parse(xml);
  }
  return [];
}

const height = Number((shell("wm size").match(/x(\d+)/) ?? [])[1] ?? 2340);
const width = Number((shell("wm size").match(/(\d+)x/) ?? [])[1] ?? 1080);
const name = n => (n.desc || n.text || n.words.slice(0, 2).join(" · ") || n.id || "без подписи").slice(0, 60);
/** Строки одного списка — одно и то же нажатие: «shop-row-12» и «shop-row-15». */
const kind = n => (n.id || name(n)).replace(/\d+/g, "#");
const words = ui => ui.filter(n => n.text && n.pkg === APP).map(n => n.text.replace(/[\d\s.,:%]+/g, "")).filter(Boolean);
const ours = ui => ui.some(n => n.pkg === APP);

/** Панель вкладок: ряд из трёх и больше кнопок одной высоты у нижнего края. */
function tabsOf(ui) {
  const low = ui.filter(n => n.press && n.pkg === APP && n.top > height * 0.86 && n.h < height * 0.12 && n.w < width * 0.45);
  const row = low.filter(n => low.filter(o => Math.abs(o.top - n.top) < 4).length >= 3);
  return row.sort((a, b) => a.x - b.x);
}

/** Который это экран: открытая вкладка и заголовок. Переключатель и шторка меняют остальное, но не их. */
const place = ui => `${tabsOf(ui).findIndex(n => n.picked)} ${words(ui)[0] ?? ""}`;

// ── Что с приложением ──────────────────────────────────────────────────

function shot(path) {
  const file = `${String(++shots).padStart(3, "0")}-${path.join(" - ").replace(/[^\p{L}\p{N} -]+/gu, "").slice(0, 90).trim()}.png`;
  try { writeFileSync(join(dir, file), adb("exec-out", "screencap", "-p")); } catch { /* снимок — не проверка */ }
}

const start = async () => { shell(`am start -n ${APP}/.MainActivity`); await sleep(4000); pid = shell(`pidof ${APP}`).trim(); };

function trouble(what, path, log) {
  const where = path.join(" → ");
  troubles.push(`${what}: ${where}`);
  writeFileSync(join(dir, `trouble-${troubles.length}.txt`), `${what}\n${where}\n\n${log}`);
  // Пометка видна на странице прогона всем, а журнал — только вошедшим.
  console.log(`::error title=${ROLE}: ${what}::${`${where}%0A${log.slice(0, 2600)}`.replace(/\r?\n/g, "%0A")}`);
  say(`!!! ${what}: ${where}`);
}

/** Живо ли. Закрылось — записать отчёт системы и открыть заново. */
async function fell(path, ui) {
  const now = shell(`pidof ${APP}`).trim();
  if (now && now === pid) {
    if (ui?.some(n => /Warehouse Pro.*(isn.t responding|не отвечает)/i.test(n.text))) { trouble("приложение зависло", path, shell("logcat -d -v brief -t 200 ActivityManager:E *:S")); shot([...path, "зависло"]); shell(`am force-stop ${APP}`); await start(); return true; }
    if (ui?.some(n => /^(Произошла ошибка|Xatolik yuz berdi)$/.test(n.text))) { trouble("экран ошибки", path, ui.map(n => n.text).filter(Boolean).join("\n")); shot([...path, "ошибка"]); await start(); return true; }
    return false;
  }
  await sleep(1500);
  const log = shell("logcat -d -b crash -v brief -t 120");
  trouble("приложение закрылось", path, log.trim() || shell("logcat -d -v brief -t 200 *:E"));
  shell("logcat -b crash -c");
  await start();
  return true;
}

const press = n => { steps++; shell(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`); };
const back = () => shell("input keyevent 4");

// ── Обход ──────────────────────────────────────────────────────────────

async function signIn() {
  shell("logcat -b crash -c");
  shell(`pm clear ${APP}`);
  for (const p of PERMISSIONS) shell(`pm grant ${APP} android.permission.${p}`);
  await start();
  let ui = [];
  for (let i = 0; i < 20; i++) { ui = await screen(); if (ui.filter(n => n.cls.endsWith("EditText")).length >= 2) break; }
  shot(["вход"]);
  const field = async i => { press((await screen(300)).filter(n => n.cls.endsWith("EditText"))[i]); await sleep(900); };
  await field(0); shell(`input text ${EMAIL}`);
  await field(1); shell(`input text ${PASSWORD}`); shell("input keyevent 66");
  for (let i = 0; i < 25; i++) { ui = await screen(); if (tabsOf(ui).length >= 3) return ui; }
  shot(["не вошли"]);
  trouble("вход не прошёл", ["вход"], ui.map(n => n.text).filter(Boolean).join("\n"));
  return null;
}

/** Вернуться туда, откуда нажимали: вкладка — своей кнопкой («назад» с неё закрывает приложение), экран — «назад». */
async function returnTo(where) {
  const tab = parseInt(where, 10);
  for (let i = 0; i < 5; i++) {
    const ui = await screen(600);
    if (place(ui) === where) return ui;
    const bar = tabsOf(ui);
    if (ours(ui) && bar.length >= 3) {
      if (!bar[tab]) return null;
      press(bar[tab]);
    } else {
      back();
      if (!ours(ui)) { await sleep(700); if (!ours(await screen(300))) await start(); }
    }
  }
  return null;
}

/** Один экран: снимок, прокрутка туда и обратно, потом кнопки по очереди. */
async function look(path, depth, known, stop) {
  let ui = await screen(1400);
  if (await fell(path, ui)) return;
  shot(path);
  say(path.join(" → ") + (ui.length ? "" : "  (экран не читается)"));
  for (const n of ui) if (/^(Не удалось|Не получилось|Ошибка|Нет доступа)/.test(n.text)) say(`  ? ${n.text}`);
  for (const [from, to] of [[0.72, 0.28], [0.72, 0.28], [0.28, 0.72], [0.28, 0.72], [0.28, 0.72]]) { shell(`input swipe ${width / 2} ${Math.round(height * from)} ${width / 2} ${Math.round(height * to)} 220`); await sleep(350); }
  ui = await screen(900);
  if (await fell([...path, "прокрутка"], ui)) return;

  const where = place(ui);
  const base = new Set(ui.map(kind));
  for (let left = PRESSES[depth] ?? 0; left > 0 && Date.now() < stop; left--) {
    const bar = tabsOf(ui);
    const can = ui.filter(n => n.press && n.pkg === APP && n.w > 20 && n.h > 20 && n.y > height * 0.04 && n.y < height * 0.98 && !bar.includes(n) && !LEAVE_ALONE.test(n.id) && !known.has(kind(n)));
    // Сначала то, чего на экране не было: это открылась шторка, и она закрывает остальное.
    const next = can.find(n => !base.has(kind(n))) ?? can[0];
    if (!next) break;
    known.add(kind(next));
    const before = words(ui).join("|");
    press(next);
    const step = [...path, name(next)];
    ui = await screen();
    if (await fell(step, ui)) return;
    if (place(ui) === where) { if (words(ui).join("|") !== before) shot(step); continue; }
    if (depth < 2 && ours(ui)) await look(step, depth + 1, known, stop); else shot(step);
    ui = await returnTo(where);
    if (!ui) return;
  }
}

/** Открыть вкладку по счёту. Ушли глубоко и не вернулись — с начала: вход уже сохранён. */
async function openTab(i) {
  let bar = tabsOf(await screen(500));
  if (bar.length < 3) { shell(`am force-stop ${APP}`); await start(); bar = tabsOf(await screen(2500)); }
  if (bar[i]) press(bar[i]);
  return bar[i] ? name(bar[i]) : null;
}

console.log(`::group::${ROLE}: обход`);
const first = await signIn();
const count = first ? tabsOf(first).length : 0;
const known = new Set();
// Сначала все вкладки по разу: времени может не хватить на кнопки, но не на это.
for (let i = 0; i < count; i++) { const tab = await openTab(i); if (tab) await look([tab], PRESSES.length, known, until); }
for (let i = 0; i < count; i++) {
  const stop = Date.now() + (until - Date.now()) / (count - i);
  // После падения приложение открылось на главной, а до остальных кнопок вкладки дойти ещё надо.
  for (let again = 0, were = -1; again < 4 && were !== troubles.length && Date.now() < stop; again++) {
    were = troubles.length;
    const tab = await openTab(i);
    if (tab) await look([tab], 0, known, stop);
  }
}
console.log("::endgroup::");
say(`Роль ${ROLE}: экранов снято ${shots}, нажатий ${steps}, бед ${troubles.length}`);
for (const t of troubles) say(`  - ${t}`);
process.exit(troubles.length > 0 || !first ? 1 : 0);

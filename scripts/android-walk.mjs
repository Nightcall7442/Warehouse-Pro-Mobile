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
import { APP, back, fell, finish, front, height, hideKeyboard, isField, keyboard, keyboardTop, kind, layers, name, orphan, ours, place, press, ROLE, say, screen, shell, shot, signIn, sleep, start, tabsOf, troubles, uncover, width, words } from "./android/phone.mjs";

const until = Date.now() + Number(process.env.MINUTES ?? 24) * 60_000;
/** Сколько кнопок нажать на экране: вкладка, открытый с неё экран, экран с него. */
const PRESSES = [36, 16, 6];
/** Выход из учётной записи закончил бы обход. */
const LEAVE_ALONE = /sign-out/;
/** После чего клавиатура уже зависала: одна беда — одна запись. */
const hung = new Set();

/**
 * Нажать так, как нажимают люди: в поле уже набирали, и клавиатуру никто не прятал.
 * Что она закрыла, человек без неё и не нажмёт — это нажимаем, спрятав.
 */
async function pressTyping(next, ui) {
  const field = isField(next) ? null : layers(ui).top.find(n => n.press && n.pkg === APP && isField(n));
  if (!field) return press(next);
  const find = nodes => layers(nodes).top.find(n => n.press && kind(n) === kind(next) && name(n) === name(next));
  if (!keyboard()) { press(field); await sleep(900); }
  const over = find(await screen(500));
  if (over && over.y + over.h / 2 < keyboardTop()) return press(over);
  hideKeyboard();
  press(find(await screen(500)) ?? next);
}

/** Поля больше нет, а клавиатура на экране — беда. Поле на месте — прячем и идём дальше. Да — экран менялся. */
async function afterTyping(next, step) {
  if (isField(next) || !keyboard()) return false;
  if (!hung.has(kind(next)) && (await orphan(step))) hung.add(kind(next)); else hideKeyboard();
  return true;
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
  for (const n of ui) if (/^(Не удалось|Не получилось|Ошибка|Нет доступа|Xatolik)|(yuklanmadi|bo'lmadi)$/.test(n.text)) say(`  ? ${n.text}`);
  for (const [from, to] of [[0.72, 0.28], [0.72, 0.28], [0.28, 0.72], [0.28, 0.72], [0.28, 0.72]]) { shell(`input swipe ${width / 2} ${Math.round(height * from)} ${width / 2} ${Math.round(height * to)} 220`); await sleep(350); }
  ui = await screen(900);
  if (await fell([...path, "прокрутка"], ui)) return;

  const where = place(ui);
  const base = new Set(ui.map(kind));
  /** Чем открыли шторки, которые сейчас на экране. */
  const openers = [];
  for (let left = PRESSES[depth] ?? 0; left > 0 && Date.now() < stop; left--) {
    const bar = tabsOf(ui);
    const { depth: lids, top } = layers(ui);
    const can = top.filter(n => n.press && n.pkg === APP && n.w > 20 && n.h > 20 && n.y > height * 0.04 && n.y < height * 0.98 && !bar.includes(n) && !LEAVE_ALONE.test(n.id) && !known.has(kind(n)));
    // Сначала то, чего на экране не было: это открылась шторка, и она закрывает остальное.
    const next = can.find(n => !base.has(kind(n))) ?? can[0];
    if (!next && lids === 0) break;
    // В шторке нажато всё — закрыть её и дальше по экрану.
    if (!next) { ui = await uncover(ui); openers.length = 0; continue; }
    known.add(kind(next));
    const before = words(ui).join("|");
    await pressTyping(next, ui);
    const step = [...path, name(next)];
    ui = await screen();
    if (await fell(step, ui)) return;
    if (await afterTyping(next, step)) ui = await screen(600);
    const now = layers(ui).depth;
    if (now > lids) openers.push(next);
    // Закрылась, а в ней остались ненажатые («Нет» нажато, «Да, отменить» — ещё нет): откроем снова.
    for (const by of openers.splice(now)) if (can.length > 1) known.delete(kind(by));
    if (place(ui) === where) { if (words(ui).join("|") !== before) shot(step); continue; }
    if (depth < 2 && ours(ui)) await look(step, depth + 1, known, stop); else shot(step);
    ui = await returnTo(where);
    if (!ui) return;
  }
}

/** Открыть вкладку по счёту. Ушли глубоко и не вернулись — с начала: вход уже сохранён. */
async function openTab(i) {
  let bar = tabsOf(await uncover(await screen(500)));
  if (bar.length < 3) {
    // Закрытое из-под чужого приложения открылось бы на той же странице, закрытое на экране — на «Главной».
    if (front() !== APP) await start();
    shell(`am force-stop ${APP}`);
    await start();
    bar = tabsOf(await screen(2500));
  }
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
finish(first !== null);

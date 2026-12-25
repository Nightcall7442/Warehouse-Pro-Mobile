#!/usr/bin/env node
/**
 * Рабочий день агента на настоящем Android: заказ со связью; без связи — заказ и
 * визит; приложение закрыли; связь вернулась — дошло всё, и ровно один раз.
 *
 * ── Зачем ──────────────────────────────────────────────────────────────
 *
 * Обход (android-walk.mjs) открывает экраны, но ни одного дела до конца не
 * доводит. А набранное в подвале лежит на диске телефона и уходит само: потеряется
 * или уйдёт дважды — узнают в магазине, а не по снимкам. Поэтому итог читается из
 * базы сервера.
 *
 *   node scripts/android-work.mjs agent <папка для снимков>
 *
 * Нужны эмулятор и сервер, как у обхода, и DATABASE_URL.
 */
import { came, job, openTab, PATIENT_S } from "./android/day.mjs";
import { adb, APP, byId, finish, name, press, pressRow, reach, say, screen, see, settled, shell, shot, signIn, sleep, start, tap, trouble } from "./android/phone.mjs";
import { connect, me, newOrders, sql } from "./android/server.mjs";

const SHOP = byId(/^order-shop-\d+$/), GOODS = byId(/^(like-last-time|add-\d+)$/);
/** Сегодня — по Ташкенту, как у приложения. */
const plans = () => sql(`SELECT id, status, COALESCE(no_order_reason, ''), shop_id FROM daily_plans WHERE agent_id = ${me} AND plan_date = DATE(CONVERT_TZ(NOW(), @@session.time_zone, '+05:00')) ORDER BY id`);
const planned = () => plans().filter(([, status]) => status === "planned").length;

const number = n => n.id.match(/\d+/)[0];
/**
 * Мимо этих магазинов. Те, что в сегодняшнем плане: заказ в них сам отметит визит, и
 * отмечать без связи станет нечего. И где заказ уже взят: второй от повтора первого не отличить.
 */
const busy = new Set(plans().map(([, , , shop]) => shop));

async function order(what) {
  await openTab("Заказы");
  await tap("Новый заказ", byId("orders-new"));
  if (!(await see(SHOP))) throw new Error("на экране нет магазинов");
  await settled(SHOP);
  const free = await reach("магазин не из плана", n => SHOP(n) && !busy.has(number(n)));
  const [shop] = await settled(byId(free.id));
  if (!shop) throw new Error("магазин уехал с экрана");
  busy.add(number(shop));
  await pressRow("магазин", byId(shop.id), GOODS);
  await see(GOODS, 30);
  await pressRow("товары", GOODS, byId("picker-done"));
  await tap("Далее", byId("picker-done"));
  if (!(await see(byId("order-submit")))) throw new Error("на экране нет «Подтвердить заказ»");
  shot([what, "проверка"]);
  await tap("Подтвердить заказ", byId("order-submit"));
  for (let i = 0; i < 25 && (await screen(700)).some(byId("order-submit")); i++) if (i === 24) throw new Error("заказ не ушёл с экрана");
  shot([what, "отправлен"]);
}

async function visit(what) {
  await openTab("Главная");
  await tap("Маршрут", n => n.desc === "Маршрут");
  await tap("Готово", n => name(n) === "Готово" && n.w > 200);
  // Был сегодня заказ (в засеве случается) — причину приложение не спрашивает и отмечает сразу.
  const why = await see(byId(/^no-order-(closed|no_money|has_stock)$/));
  if (why) { press(why); await tap("Закрыть визит", byId("no-order-confirm")); }
  else say("  причину не спросили: сегодня заказ уже был");
  await sleep(1500);
  shot([what, "отмечен"]);
}

console.log("::group::Рабочий день агента");
const first = await signIn();
if (first) {
  adb("emu", "geo", "fix", "60.6318", "41.5530");
  await job("заказ со связью", async () => {
    await order("заказ со связью");
    await came("заказ со связью", () => newOrders().length === 1, 30);
  });

  const had = newOrders().length;
  const left = planned();
  await connect(false);
  await job("заказ без связи", () => order("заказ без связи"));
  if (left > 0) await job("визит без связи", () => visit("визит без связи"));
  else say("Планов на сегодня нет — визит пропущен");
  if (newOrders().length !== had) trouble("связь не пропала", ["заказ без связи"], "Заказ дошёл, хотя телефон был без сети: проверка ничего не проверила.");

  await job("закрыли и открыли без связи", async () => {
    shell(`am force-stop ${APP}`);
    await start();
    await openTab("Заказы", 40);
    if (!(await see(byId(/^queued-/)))) throw new Error("заказа, набранного без связи, на телефоне нет");
    shot(["без связи", "ждёт отправки"]);
  });

  await connect(true);
  await job("связь вернулась", async () => {
    await came("заказ без связи", () => newOrders().length > had, PATIENT_S);
    if (left > 0) await came("визит без связи", () => planned() < left, PATIENT_S);
    // Второй раз то же самое уйти не должно: очередь ещё живёт, приложение открывают снова.
    shell(`am force-stop ${APP}`);
    await start();
    await sleep(45_000);
    if (newOrders().length > had + 1) trouble("заказ ушёл не один раз", ["связь вернулась"], newOrders().join("\n"));
    if (await see(byId("unsent-strip"), 5)) trouble("всё ушло, а телефон говорит «не отправлено»", ["связь вернулась"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
    shot(["связь вернулась", "всё дошло"]);
  });

  for (const [id, shop, total, lines] of newOrders()) {
    say(`  заказ ${id}: магазин ${shop}, строк ${lines}, сумма ${total}`);
    if (!(Number(total) > 0 && Number(lines) > 0)) trouble("заказ пустой", [`заказ ${id}`], `строк ${lines}, сумма ${total}`);
  }
}
finish(Boolean(first));

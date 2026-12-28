#!/usr/bin/env node
/**
 * Звонок посреди дела — на настоящем Android: человек свернул приложение, телефон
 * его закрыл, человек вернулся — и стоит там же, с тем же набранным.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * После каждого такого звонка приложение открывалось на «Главной», и к начатому
 * заказу заново шли через список и карточку магазина. В тестах
 * (src/__tests__/comes-back*.test.tsx) приложение закрывают понарошку. Успевает ли
 * оно записать место, когда его закрывает сам Android, и то ли потом рисует —
 * видно только здесь.
 *
 * А упавшее в руках обязано открыться на «Главной»: вернись оно на сломанный
 * экран, человек не вышел бы из него до переустановки.
 *
 *   node scripts/android-return.mjs agent|courier <папка для снимков>
 *
 * Нужны эмулятор, сервер и DATABASE_URL — как у заказов.
 */
import { came, inView, job, number, opened, openTab, placed, SHOP } from "./android/day.mjs";
import { APP, back, byId, finish, height, hideKeyboard, name, phoneCloses, press, pressRow, reach, ROLE, say, says, screen, see, shell, shot, signIn, sleep, start, tabsOf, tap, trouble, width } from "./android/phone.mjs";
import { newOrders, sql } from "./android/server.mjs";

const ADD = byId(/^add-\d+$/), ROW = byId(/^shop-row-\d+$/);

/** Звонок: свернули, телефон закрыл приложение, вернулись. Дальше на экране обязано быть то же (page). */
async function call(what, page) {
  shell("input keyevent 3");
  await sleep(3000);
  await phoneCloses();
  const from = Date.now();
  await start();
  const there = await see(byId(page), 60);
  shot([what, "после звонка"]);
  if (!there) throw new Error("открылось не там, откуда ушли");
  say(`  ${what}: там же, через ${Math.round((Date.now() - from) / 1000)} с`);
  if ((await screen()).some(says("Продолжить черновик?"))) trouble("о черновике спросили, хотя заказ открыт", [what], "Набранное уже на экране.");
}

/** Набрать в поле. Клавиатуру прячем: дальше читаем то, что под ней. */
async function type(what, field, text) {
  press(await reach(what, byId(field)));
  await sleep(1200);
  shell(`input text ${text}`);
  hideKeyboard();
}

/** Что стоит в поле или в сумме. Вернувшись, страница открывается с начала — до поля её листают. */
async function read(id) {
  for (let i = 0; i < 9; i++) {
    const node = (await screen(700)).find(byId(id));
    if (node) return [node.text, ...node.words].join(" ").trim();
    shell(`input swipe ${width / 2} ${Math.round(height * 0.65)} ${width / 2} ${Math.round(height * 0.4)} 400`);
  }
  return "нет на экране";
}
async function same(what, id, was) {
  const now = await read(id);
  say(`  ${id}: ${now}`);
  if (now !== was) trouble("набранное другое", [what, id], `было: ${was}\nстало: ${now}`);
}

/** Открыть, когда страниц поверх вкладок быть не должно. null — вкладок так и нет: открылось что-то ещё. */
async function toTabs(what) {
  await start();
  const there = await opened(60);
  const ui = await screen();
  shot([what, "открыли снова"]);
  if (!there) trouble("открылась страница, которой быть не должно", [what], ui.map(n => n.text).filter(Boolean).join("\n"));
  return there ? ui : null;
}

async function agent() {
  await job("звонки посреди заказа", async () => {
    await openTab("Заказы");
    await tap("Новый заказ", byId("orders-new"));
    if (!(await see(SHOP))) throw new Error("на экране нет магазинов");
    await placed(SHOP);
    const shop = number(await pressRow("магазин", SHOP, ADD, rows => inView(rows)[0]));
    await pressRow("товар", ADD, byId("picker-done"));
    await call("товары", "picker-done");

    await tap("Далее", byId("picker-done"));
    if (!(await see(byId("order-submit")))) throw new Error("на экране нет «Подтвердить заказ»");
    await type("Примечание", "order-notes", "PozvonitZaranee");
    const notes = await read("order-notes"), sum = await read("order-total");
    shot(["проверка", "до звонка"]);
    // Телефон закрывает его раз за разом: вечером между двумя заказами — и трижды.
    for (const which of ["первый звонок", "второй звонок"]) {
      await call(`проверка, ${which}`, "order-submit");
      await same(which, "order-total", sum);
      await same(which, "order-notes", notes);
    }

    back();
    if (!(await see(byId("picker-done")))) throw new Error("«назад» с проверки не вернул к товарам");
    await tap("Далее", byId("picker-done"));
    const had = newOrders().length;
    await tap("Подтвердить заказ", byId("order-submit"));
    if (!(await came("заказ", () => newOrders().length > had, 40))) return;
    const [id, where, total, lines] = newOrders()[had];
    say(`  заказ ${id}: магазин ${where}, строк ${lines}, сумма ${total}`);
    if (where !== shop || lines !== "1" || !(Number(total) > 0)) trouble("заказ не тот", ["звонки посреди заказа"], `ждали магазин ${shop} и одну строку`);

    // Ушедший заказ открываться снова не должен: его отправили бы второй раз.
    for (let i = 0; i < 20 && (await screen(600)).some(byId("order-submit")); i++) if (i === 19) throw new Error("заказ ушёл, а экран остался");
    shell("input keyevent 3");
    await sleep(3000);
    await phoneCloses();
    await toTabs("заказ ушёл");
    if (newOrders().length !== had + 1) trouble("заказ ушёл не один раз", ["заказ ушёл"], newOrders().join("\n"));
  });

  /** Карточка магазина: какая открыта, видно по имени. */
  async function openShop() {
    await openTab("Магазины");
    if (!(await see(ROW, 30))) throw new Error("на экране нет магазинов");
    await placed(ROW);
    const id = number(await pressRow("магазин", ROW, byId("shop-new-order"), rows => inView(rows)[0]));
    return sql(`SELECT name FROM shops WHERE id = ${id}`)[0][0];
  }

  await job("звонок на карточке магазина", async () => {
    const title = await openShop();
    await call("карточка магазина", "shop-new-order");
    if (!(await see(says(title), 10))) trouble("открылся другой магазин", ["карточка магазина"], `ждали «${title}»`);
    back();
    if (!(await see(ROW))) throw new Error("«назад» с карточки не вернул к списку");
    const tab = tabsOf(await screen()).find(n => n.picked);
    if (!tab || !name(tab).startsWith("Магазины")) trouble("«назад» с карточки ведёт не туда", ["карточка магазина"], tab ? name(tab) : "вкладок нет");
    shot(["карточка магазина", "назад"]);
  });

  await job("закрылось в руках", async () => {
    await openShop();
    shell(`am force-stop ${APP}`);
    const ui = await toTabs("закрылось в руках");
    if (ui && tabsOf(ui).findIndex(n => n.picked) !== 0) trouble("закрылось в руках, а открылось не на «Главной»", ["закрылось в руках"], ui.map(n => n.text).filter(Boolean).join("\n"));
  });
}

async function courier() {
  await job("звонок у двери", async () => {
    await openTab("Доставки");
    // Кнопку нижней точки закрывают вкладки.
    const stop = await reach("Доставлено", n => /^stop-done-\d+$/.test(n.id) && n.y < height * 0.86);
    const id = number(stop);
    press(stop);
    press(await reach("Другая сумма", byId("given-other")));
    await type("Сумма", "deliver-sum", "1000");
    const sum = await read("deliver-sum");
    shot(["сдача", "до звонка"]);
    await call("сдача", "deliver-send");
    await same("сдача", "deliver-sum", sum);

    press(await reach("Вся сумма", byId("given-full"), "up"));
    await tap("Завершить доставку", byId("deliver-send"));
    await came("доставка", () => sql(`SELECT delivery_status FROM orders WHERE id = ${id}`)[0][0] === "delivered", 40);
  });
}

console.log("::group::Звонок посреди дела");
const first = await signIn();
if (first) await (ROLE === "courier" ? courier() : agent());
finish(Boolean(first));

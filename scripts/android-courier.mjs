#!/usr/bin/env node
/**
 * Рейс курьера на настоящем Android: сдал заказ с деньгами со связью; без связи —
 * второй; приложение закрыли; связь вернулась — дошло, и деньги записаны один раз.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * Товар отдан, деньги взяты, а отметка лежит на телефоне. Потеряется — магазин
 * останется должен то, что заплатил; уйдёт дважды — у курьера «на руках» вдвое
 * больше, чем в кармане. Поэтому считаются платежи в базе сервера, а не слова на
 * экране.
 *
 *   node scripts/android-courier.mjs courier <папка для снимков>
 *
 * Нужны эмулятор и сервер, как у обхода, и DATABASE_URL.
 */
import { came, job, openTab, PATIENT_S } from "./android/day.mjs";
import { APP, byId, finish, height, press, say, screen, see, shell, shot, signIn, sleep, start, tap, trouble, width } from "./android/phone.mjs";
import { connect, sql } from "./android/server.mjs";

/** Заказ глазами офиса: закрыт ли, сколько раз и сколько по нему заплачено, когда отдан. */
function order(id) {
  const [[state, total, times, paid, at]] = sql(`SELECT o.delivery_status, o.total, COUNT(p.id), COALESCE(SUM(p.amount), 0), COALESCE(UNIX_TIMESTAMP(o.delivered_at), 0) FROM orders o LEFT JOIN payments p ON p.order_id = o.id AND p.type = 'payment' WHERE o.id = ${id} GROUP BY o.id`);
  return { closed: state === "delivered", total: Number(total), times: Number(times), paid: Number(paid), at: Number(at) * 1000 };
}

/** Прокрутить до нужного: у большого заказа деньги ниже товаров, а кнопку точки закрывают вкладки. */
async function reach(what, find) {
  for (let i = 0; i < 8; i++) {
    const node = await see(n => n.press && find(n) && n.y < height * 0.86, i === 0 ? 20 : 1);
    if (node) return node;
    shell(`input swipe ${width / 2} ${Math.round(height * 0.7)} ${width / 2} ${Math.round(height * 0.45)} 300`);
  }
  throw new Error(`на экране нет «${what}»`);
}

/** Сдать следующую точку рейса, взяв всю сумму. */
async function hand(what) {
  await openTab("Доставки");
  const stop = await reach("Доставлено", byId(/^stop-done-\d+$/));
  const id = Number(stop.id.replace(/\D+/g, ""));
  const was = order(id);
  press(stop);
  press(await reach("Вся сумма", byId("given-full")));
  await sleep(800);
  shot([what, "сдача"]);
  const at = Date.now();
  await tap("Завершить доставку", byId("deliver-send"));
  for (let i = 0; i < 25 && (await screen(700)).some(byId("deliver-send")); i++) if (i === 24) throw new Error("сдача не ушла с экрана");
  shot([what, "отправлена"]);
  say(`  заказ ${id}: взяли ${was.total - was.paid}`);
  return { id, was, at };
}

/** Деньги записаны один раз и все; время — то, когда отдали, а не когда нашлась связь. */
function right(what, { id, was, at }) {
  const now = order(id);
  const seen = `платежей ${now.times}, было ${was.times}; заплачено ${now.paid} из ${now.total}; отдан ${new Date(now.at).toISOString()}, на телефоне ${new Date(at).toISOString()}`;
  say(`  заказ ${id}: ${seen}`);
  if (now.times > was.times + 1) trouble("деньги записаны не один раз", [what], seen);
  else if (Math.abs(now.paid - now.total) > 0.01) trouble("деньги не сошлись", [what], seen);
  if (Math.abs(now.at - at) > 20_000) trouble("время доставки чужое", [what], seen);
}

console.log("::group::Рейс курьера");
const first = await signIn();
if (first) {
  await job("доставка со связью", async () => {
    const done = await hand("доставка со связью");
    if (await came("доставка со связью", () => order(done.id).closed, 30)) right("доставка со связью", done);
  });

  await connect(false);
  const late = await job("доставка без связи", () => hand("доставка без связи"));
  if (late) {
    if (order(late.id).closed) trouble("связь не пропала", ["доставка без связи"], "Отметка дошла, хотя телефон был без сети: проверка ничего не проверила.");
    await job("закрыли и открыли без связи", async () => {
      shell(`am force-stop ${APP}`);
      await start();
      await openTab("Доставки", 40);
      if (!(await see(byId(`marked-${late.id}`)))) throw new Error("отметки, сделанной без связи, на телефоне нет");
      shot(["без связи", "ждёт отправки"]);
    });
  }

  await connect(true);
  if (late) {
    await job("связь вернулась", async () => {
      const came1 = await came("доставка без связи", () => order(late.id).closed, PATIENT_S);
      // Второй раз то же самое уйти не должно: приложение открывают снова.
      shell(`am force-stop ${APP}`);
      await start();
      await sleep(45_000);
      if (came1) right("доставка без связи", late);
      if (await see(byId("unsent-strip"), 5)) trouble("всё ушло, а телефон говорит «не отправлено»", ["связь вернулась"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
      shot(["связь вернулась", "всё дошло"]);
    });
  }
}
finish(Boolean(first));

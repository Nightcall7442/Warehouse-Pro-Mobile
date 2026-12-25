#!/usr/bin/env node
/**
 * Заказ с телефона — каждой дверью и до конца: с главной, из «Заказов», с
 * карточки магазина, из каталога и на точку, которую тут же и завели.
 *
 * ── Зачем ──────────────────────────────────────────────────────────────
 *
 * «Агенты не могут брать заказы» — так на местах звучала беда APK 1.1.0:
 * «Магазины» закрывали приложение, а кнопка «Новый заказ» появлялась не на
 * каждом телефоне. Обход (android-walk.mjs) нажимает всё подряд, но заказ до
 * конца не доводит. Здесь каждый путь кончается строкой в базе: на тот ли
 * магазин заказ и за тем ли человеком.
 *
 * Последний путь — тот, на котором заказ теряли вместе с магазином: фото новой
 * точки снимает камера телефона, и телефон с малой памятью закрывает приложение,
 * пока человек снимает.
 *
 *   node scripts/android-orders.mjs agent|ceo <папка для снимков>
 *
 * Нужны эмулятор и сервер, как у обхода, и DATABASE_URL.
 */
import { came, job, openTab } from "./android/day.mjs";
import { again, alive, APP, back, byId, finish, front, height, hideKeyboard, keyboard, name, orphan, phoneKeyboard, press, pressOver, pressRow, reach, ROLE, roll, say, screen, see, settled, shell, shot, signIn, sleep, tap, trouble } from "./android/phone.mjs";
import { me, newOrders, sql } from "./android/server.mjs";

const SHOP = byId(/^order-shop-\d+$/);
/** Что за магазином: товары, а набрали в каталоге — сразу проверка. */
const NEXT = byId(/^(picker-search|order-submit)$/);
const says = words => n => [n.desc, n.text, ...n.words].some(w => w.includes(words));
const number = n => n.id.match(/\d+/)[0];
/** Кому директор отдаёт продажу. */
const [[agent, agentName]] = sql("SELECT id, name FROM users WHERE email = 'agent-urgench@demo-uz.uz'");
let taken = 0;
/** Начатое доведено до конца: черновику взяться неоткуда. */
let clean = true;
/** Застряло раньше — и ждёт ответа даже после заказа из каталога: тот о черновике не спрашивает. */
let stuck = false;

// В засеве три десятка магазинов, у настоящей фирмы — сотни; на длинном списке прежняя версия и закрывалась.
sql(`INSERT INTO shops (tenant_id, name, owner_name, phone, address, city, district, gps_lat, gps_lng, agent_id, status)
  SELECT s.tenant_id, CONCAT(s.name, ' ', k.n), s.owner_name, s.phone, s.address, s.city, s.district, s.gps_lat + k.n / 500, s.gps_lng, s.agent_id, s.status
  FROM shops s JOIN (SELECT 2 AS n UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6) k WHERE s.tenant_id = (SELECT tenant_id FROM users WHERE id = ${me})`);

/** Прошлое дело застряло — отвечаем «Начать заново», чтобы не потянуло за собой следующее. А ушло — вопроса быть не должно. */
async function fresh() {
  stuck ||= !clean;
  const asked = (await screen()).find(n => n.press && says("Начать заново")(n));
  if (!asked) return;
  if (!stuck) trouble("ушло, а черновик остался", ["новый заказ"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
  press(asked);
  stuck = false;
}

/** Строки на виду: верхнюю наполовину закрывает заголовок, и касание достаётся ему. */
const inView = rows => rows.filter(n => n.top > height * 0.3 && n.y < height * 0.85);

/** Магазин по счёту. Место уточняется уже на экране, и строки меняются местами — ждём, пока встанут. */
async function pickShop(nth) {
  if (!(await see(SHOP))) throw new Error("на экране нет магазинов");
  await fresh();
  if (taken === 0) roll();
  clean = false;
  return number(await pressRow("магазин", SHOP, NEXT, rows => inView(rows)[Math.min(nth, inView(rows).length - 1)]));
}

const pickGoods = async () => {
  await see(byId(/^add-\d+$/), 30);
  await pressRow("товар", byId(/^add-\d+$/), byId("picker-done"));
  await tap("Далее", byId("picker-done"));
};

/**
 * Магазин и товар — поиском, количество — числом, и клавиатуру при этом никто не
 * прячет: на месте её тоже не прячут. Она оставалась поверх «Товаров» и
 * «Подтвердить заказ», а окно с числом вставало под неё.
 */
async function type(what, field, text) {
  await tap(what, byId(field), 30);
  await sleep(1200);
  shell(`input text ${text}`);
}
async function searchGoods(what) {
  await type("поиск товара", "picker-search", "MLK-001");
  let found = [];
  for (let i = 0; i < 15 && found.length !== 1; i++) found = (await screen(700)).filter(byId(/^add-\d+$/));
  if (found.length !== 1) throw new Error("товар по коду не нашёлся");
  // Набирают, не двигая список: ни «В заказ», ни «− 1 +» не закрыты.
  await pressOver("В заказ", byId(found[0].id), byId("picker-done"));
  await pressOver("количество", byId(`amount-${number(found[0])}`), byId("picker-done"));
  if (!(await see(byId("amount-input")))) throw new Error("окно с количеством не открылось");
  await sleep(1200);
  shell("input text 3");
  await sleep(800);
  shot([what, "сколько"]);
  if (phoneKeyboard.shown && !keyboard()) trouble("в окне с количеством стоит курсор, а клавиатуры нет", [what, "сколько"], "Окно открыли из поиска: клавиатура ушла вместе с ним.");
  // Кнопка под клавиатурой не нажмётся: касание уйдёт в клавишу.
  await tap("Готово", byId("amount-save"));
  for (let i = 0; i < 8 && (await screen(500)).some(byId("amount-save")); i++) if (i === 7) throw new Error("окно с количеством не закрылось: кнопка под клавиатурой");
  await orphan([what, "количество"]);
  await tap("Далее", byId("picker-done"));
}

/** Проверка и «Подтвердить»; дальше слово за базой: заказ один, на этот магазин и за этим человеком. */
async function confirm(what, shop, whose = me) {
  if (!(await see(byId("order-submit")))) throw new Error("на экране нет «Подтвердить заказ»");
  await orphan([what, "проверка"]);
  if (whose !== me) {
    press(await reach("Продажа засчитывается", byId("order-seller")));
    await tap(agentName, n => says(agentName)(n) && n.id !== "order-seller");
    if (!(await see(n => n.id === "order-seller" && n.desc.includes(agentName)))) throw new Error("продажу не удалось отдать агенту");
  }
  shot([what, "проверка"]);
  const had = newOrders().length;
  await tap("Подтвердить заказ", byId("order-submit"));
  if (!(await came(what, () => newOrders().length > had, 40))) return;
  taken++;
  const [id, where, total, lines, seller] = newOrders()[had];
  say(`  заказ ${id}: магазин ${where}, за ${seller}, строк ${lines}, сумма ${total}`);
  if (where !== String(shop) || seller !== String(whose) || !(Number(total) > 0 && Number(lines) > 0)) trouble("заказ не тот", [what], `ждали магазин ${shop} за ${whose}`);
  for (let i = 0; i < 20 && (await screen(600)).some(byId("order-submit")); i++) if (i === 19) throw new Error("заказ ушёл, а экран остался");
  shot([what, "отправлен"]);
  clean = true;
}

/** «+» на выборе магазина: имя и место. */
async function fillShop(title) {
  if (!(await see(SHOP))) throw new Error("на экране нет магазинов");
  await fresh();
  await tap("Новый магазин", n => n.desc === "Новый магазин");
  if (!(await see(byId("shop-name")))) throw new Error("анкета не открылась");
  await fresh();
  clean = false;
  await tap("Название", byId("shop-name"));
  await sleep(800);
  shell(`input text ${title}`);
  hideKeyboard();
  await findPlace();
}

/** Место. На Android 9 и 16 поверх встаёт окно Google «включите точное место»: человек соглашается, а ответ приложение ждёт недолго. */
async function findPlace() {
  let asked = 0;
  press(await reach("Место на карте", byId("shop-point")));
  for (const until = Date.now() + 90_000; Date.now() < until;) {
    const ui = await screen(700);
    if (ui.some(says("Место найдено"))) return;
    const agree = ui.find(n => n.pkg === "com.google.android.gms" && /^(turn on|ok|agree|yes|включить|ок)$/i.test(n.text || n.desc));
    if (agree) { say(`  Google спросил о месте: ${name(agree)}`); press(agree); }
    else if (ui.some(says("Место не нашлось")) && asked++ < 2) press(await reach("Место на карте", byId("shop-point")));
  }
  throw new Error("место не найдено");
}
const shops = title => sql(`SELECT id, photo_url IS NOT NULL, gps_lat IS NOT NULL FROM shops WHERE name = '${title}'`);
async function createShop(what, title) {
  await tap("Создать магазин", byId("shop-create"));
  if (!(await came(what, () => shops(title).length > 0, 60))) throw new Error("магазин не создан");
  const [[id, photo, point]] = shops(title);
  say(`  магазин ${id}: фото ${photo === "1" ? "есть" : "нет"}, место ${point === "1" ? "есть" : "нет"}`);
  if (point !== "1") trouble("место не дошло до сервера", [what], title);
  if (shops(title).length > 1) trouble("магазин создан дважды", [what], shops(title).join("\n"));
  return { id, photo: photo === "1" };
}

// ── Камера ─────────────────────────────────────────────────────────────

/** Открыть камеру. На Android 7–9 она просит ещё и доступ к памяти. Камера эмулятора бывает, что падает сама, — тогда false. */
async function openCamera() {
  // Своё камера эмулятора спросила бы сама, а на Android 10 после ответа падает.
  for (const p of ["CAMERA", "RECORD_AUDIO", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE"]) shell(`pm grant com.android.camera2 android.permission.${p}`);
  press(await reach("Фото", byId("shop-photo"), "up"));
  await tap("Сделать фото", says("Сделать фото"));
  for (let i = 0; i < 20 && !/camera/i.test(front()); i++) {
    const allow = (await screen(500)).find(n => n.press && /permission_allow/.test(n.id));
    if (allow) { say(`  телефон спросил: ${name(allow)}`); press(allow); }
  }
  if (/camera/i.test(front())) return true;
  if (!/launcher/i.test(front())) throw new Error("камера не открылась");
  say("  ? камера упала сама, снимка не будет");
  return false;
}

/** Мало памяти: система закрывает то, что не на виду. Черновик пишется, когда нас свернули. */
async function die(camera) {
  await sleep(2500);
  shot([camera ? "камера открыта" : "камера упала"]);
  const was = shell(`pidof ${APP}`).trim();
  shell(`am kill ${APP}`);
  await sleep(1000);
  if (shell(`pidof ${APP}`).trim() === was) shell(`su 0 kill -9 ${was}`);
  await sleep(1000);
  if (shell(`pidof ${APP}`).trim() === was) throw new Error("приложение не закрылось — проверять нечего");
  say(`  приложение закрыто, ${camera ? "камера на экране" : "на экране рабочий стол"}`);
}

/** У каждой версии Android камера своя: затвор, потом «готово», — пока сверху снова не окажемся мы. */
async function shoot() {
  for (let i = 0; i < 20 && front() !== APP; i++) {
    if (/launcher/i.test(front())) break;
    if (!alive()) return false;
    const ui = (await screen(1000)).filter(n => n.press);
    const at = ui.find(n => /done|confirm|permission_allow/i.test(n.id)) ?? ui.find(n => /^(done|next|ok|got it|allow|готово)$/i.test(name(n))) ?? ui.find(n => /shutter/i.test(n.id + n.desc));
    if (at) press(at);
  }
  if (front() === APP) return true;
  say("  ? снять не вышло, выходим из камеры без снимка");
  shot(["камера не сняла"]);
  for (let i = 0; i < 4 && front() !== APP && !/launcher/i.test(front()); i++) { back(); await sleep(1500); }
  return false;
}

// ── Пути ───────────────────────────────────────────────────────────────

console.log("::group::Заказы");
const first = await signIn();
if (first) {
  const office = ROLE === "ceo";
  await job("заказ с главной", async () => {
    await openTab("Главная");
    press(await reach("Новый заказ", says("Новый заказ")));
    const shop = await pickShop(0);
    await pickGoods();
    // Директор берёт заказ за агента магазина: продажа и комиссия — агенту.
    await confirm("заказ с главной", shop, office ? agent : me);
  });

  await job("заказ из «Заказов»", async () => {
    await openTab("Заказы");
    await tap("Новый заказ", byId("orders-new"));
    const shop = await pickShop(1);
    await searchGoods("заказ из «Заказов»");
    await confirm("заказ из «Заказов»", shop);
  });

  await job("заказ с карточки магазина", async () => {
    await openTab("Магазины");
    if (!(await see(byId(/^shop-row-\d+$/), 30))) throw new Error("на экране нет магазинов");
    roll();
    const [row] = inView(await settled(byId(/^shop-row-\d+$/)));
    if (!row) throw new Error("список пролистали, и магазинов на экране нет");
    press(row);
    await tap("Заказ", byId("shop-new-order"), 30);
    await pickGoods();
    await confirm("заказ с карточки магазина", number(row));
  });

  if (!office) await job("заказ из каталога", async () => {
    await openTab("Каталог");
    await tap("товар", byId(/^add-\d+$/), 30);
    await tap("Оформить", says("Оформить"));
    await confirm("заказ из каталога", await pickShop(2));
  });

  await job("заказ на новую точку", async () => {
    await openTab("Заказы");
    await tap("Новый заказ", byId("orders-new"));
    await fillShop("NovayaTochka1");
    const { id } = await createShop("новая точка", "NovayaTochka1");
    // Заказ уже на неё: искать её в списке не просят.
    await pickGoods();
    await confirm("заказ на новую точку", id);
  });

  await job("новая точка с фото, приложение закрыто из-под камеры", async () => {
    const title = "NovayaTochka2";
    await openTab("Заказы");
    await tap("Новый заказ", byId("orders-new"));
    await fillShop(title);
    const camera = await openCamera();
    await die(camera);
    const snapped = camera && await shoot();
    // Камера вешает машину с Android 9 целиком. Приложение в этот миг закрыто — виновато не оно, а остальное уже проверено.
    if (!alive()) {
      console.log(`::warning title=${ROLE}: снимок не проверен::Машина с телефоном зависла на камере, приложение было закрыто. Заказы до этого дошли.`);
      say("  ? машина с телефоном зависла на камере: снимок не проверен");
      return;
    }
    await again();
    const form = await see(byId("shop-name"), 60);
    if (form?.text !== title) {
      trouble("анкета не открылась сама", ["камера"], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
      await openTab("Магазины");
      await tap("Новый магазин", n => n.desc === "Новый магазин");
      await tap("Продолжить", says("Продолжить"));
    }
    shot(["анкета после камеры"]);
    const { id, photo } = await createShop("новая точка с фото", title);
    // Без снимка — тоже проверка: анкета обязана пережить и камеру, из которой вышли ни с чем.
    if (snapped && !photo) trouble("снимок не дошёл до сервера", ["камера"], title);
    await openTab("Заказы");
    await tap("Новый заказ", byId("orders-new"));
    await type("поиск магазина", "order-shop-search", title);
    await tap(title, byId(`order-shop-${id}`), 30);
    if (!(await see(byId(/^add-\d+$/), 30))) throw new Error("на экране нет «товар»");
    await orphan(["заказ на точку с фото", "товары"]);
    await pickGoods();
    await confirm("заказ на точку с фото", id);
  });

  if (newOrders().length !== taken) trouble("заказов в базе не столько, сколько взяли", ["итог"], `взяли ${taken}\n${newOrders().join("\n")}`);
  say(`Заказов взято и дошло: ${taken}`);
}
finish(Boolean(first));

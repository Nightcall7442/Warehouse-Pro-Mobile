/**
 * Сервер глазами проверки: сколько строк на самом деле дошло и есть ли у
 * телефона связь. Экран может сказать «отправлено» и ошибиться — офис видит базу.
 *
 * База живёт один прогон (.github/workflows/android.yml). Пишут в неё только
 * android-orders.mjs — магазины, чтобы список был длинным, как у настоящей фирмы, —
 * и fullStock ниже.
 */
import { execFileSync } from "node:child_process";
import { adb, EMAIL, shell, sleep } from "./phone.mjs";

const db = new URL(process.env.DATABASE_URL);

/** Строки ответа, поля — как есть, текстом. */
export const sql = q => execFileSync("mysql", [`-h${db.hostname}`, `-P${db.port || 3306}`, `-u${db.username}`, `-p${db.password}`, "--default-character-set=utf8mb4", "-N", "-B", "-e", q, db.pathname.slice(1)], { stdio: ["ignore", "pipe", "ignore"] })
  .toString().trim().split("\n").filter(Boolean).map(line => line.split("\t"));

/** Кто вошёл. */
export const [[me]] = sql(`SELECT id FROM users WHERE email = '${EMAIL}'`);

/** Заказы, которых до проверки не было: номер, магазин, сумма, строк, за кем. База живёт один прогон — других и нет. */
const [[last]] = sql("SELECT COALESCE(MAX(id), 0) FROM orders");
export const newOrders = () => sql(`SELECT o.id, o.shop_id, o.total, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id), o.agent_id FROM orders o WHERE o.id > ${last} ORDER BY o.id`);

/** Склад с запасом: «как в прошлый раз» у оптового магазина — сотни килограммов, а больше остатка приложение взять не даёт. */
export const fullStock = () => sql(`UPDATE warehouse_stock SET current_stock = reserved + 9000, available = 9000 WHERE available > 0 AND available < 9000 AND tenant_id = (SELECT tenant_id FROM users WHERE id = ${me})`);

/** Сколько точек слежения снято после этого мгновения и дошло. */
export const pointsSince = when => Number(sql(`SELECT COUNT(*) FROM agent_locations WHERE agent_id = ${me} AND UNIX_TIMESTAMP(COALESCE(recorded_at, created_at)) > ${when / 1000}`)[0][0]);

/** Связь: в подвале нет и сети, и сервера. Режим полёта — чтобы об этом знал сам телефон. */
export async function connect(on) {
  if (!on) adb("reverse", "--remove", "tcp:3100");
  shell(`cmd connectivity airplane-mode ${on ? "disable" : "enable"}`);
  if (on) adb("reverse", "tcp:3100", "tcp:3100");
  await sleep(3000);
}

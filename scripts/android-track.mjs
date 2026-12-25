#!/usr/bin/env node
/**
 * Слежение на настоящем Android: включить его пальцем, убрать телефон в карман,
 * проехать маршрут — и посмотреть, что из этого оказалось на сервере.
 *
 * ── Зачем ──────────────────────────────────────────────────────────────
 *
 * Слежение живёт вне экранов: служба с уведомлением, задания системы, буфер на
 * диске. В браузере ничего этого нет, а на телефоне поломка молчит: переключатель
 * горит, а карта у руководителя пустая.
 *
 *   node scripts/android-track.mjs agent <папка для снимков>
 *
 * Едем тремя отрезками: экран погашен; пропала связь; приложение смахнули из
 * недавних. Нужны эмулятор и сервер, как у обхода (android-walk.mjs), и
 * DATABASE_URL — точки считаются там, где их увидит руководитель.
 */
import { execFileSync } from "node:child_process";
import { adb, APP, back, EMAIL, fell, finish, height, keep, name, press, say, screen, shell, shot, signIn, sleep, start, trouble, width } from "./android/phone.mjs";

/** Обещано «в пути — раз в две минуты»; столько молчать уже нельзя. */
const SILENT_MIN = 5;
/** Хуже этого сервер точку не берёт ни на карту, ни в проверку визита (web services/visit-stay). */
const ROUGH_M = 200;
const MINUTE = Number(process.env.MINUTE_MS ?? 60_000);

// ── Что на сервере ─────────────────────────────────────────────────────

const db = new URL(process.env.DATABASE_URL);
const sql = q => execFileSync("mysql", [`-h${db.hostname}`, `-P${db.port || 3306}`, `-u${db.username}`, `-p${db.password}`, "-N", "-B", "-e", q, db.pathname.slice(1)], { stdio: ["ignore", "pipe", "ignore"] })
  .toString().trim().split("\n").filter(Boolean).map(line => line.split("\t"));
const [[agent]] = sql(`SELECT id FROM users WHERE email = '${EMAIL}'`);
const [[already]] = sql("SELECT COALESCE(MAX(id), 0) FROM agent_locations");

// ── Дорога ─────────────────────────────────────────────────────────────

/** Где телефон был на самом деле: с этим сверяются точки. */
const road = [];
let at = { lat: 41.2995, lng: 69.2401 };
let stuck = false;
/** Тридцать метров на северо-восток раз в три секунды — 36 км/ч. */
function go() {
  const m = 30 / Math.SQRT2;
  at = { lat: at.lat + m / 111_320, lng: at.lng + m / (111_320 * Math.cos(at.lat * Math.PI / 180)) };
  try { adb("emu", "geo", "fix", at.lng.toFixed(6), at.lat.toFixed(6)); } catch (e) { if (!stuck) trouble("эмулятор не едет", ["слежение"], String(e)); stuck = true; }
  road.push({ t: Date.now(), ...at });
}
const metres = (a, b) => Math.round(Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos(a.lat * Math.PI / 180)));

/** Точки этой поездки по времени съёмки; off — на сколько метров мимо того места, где телефон был. */
function points() {
  return sql(`SELECT UNIX_TIMESTAMP(COALESCE(recorded_at, created_at)), UNIX_TIMESTAMP(created_at), lat, lng, COALESCE(accuracy, 0) FROM agent_locations WHERE id > ${already} AND agent_id = ${agent} ORDER BY 1`)
    .map(row => { const [t, got, lat, lng, accuracy] = row.map(Number); return { t: t * 1000, late: got - t, lat, lng, accuracy }; })
    .map(p => ({ ...p, off: metres(p, road.reduce((best, r) => (Math.abs(r.t - p.t) < Math.abs(best.t - p.t) ? r : best), road[0])) }));
}

const legs = [];
async function ride(what, minutes) {
  const from = Date.now();
  say(`Едем ${minutes} мин: ${what}`);
  for (let i = 0; i < minutes; i++) { await sleep(MINUTE); say(`  ${i + 1} мин, точек на сервере: ${points().length}`); }
  legs.push({ what, from, to: Date.now() });
}

// ── Телефон ────────────────────────────────────────────────────────────

/** Кнопки окон системы: «При использовании приложения», «Разрешить всегда», «ОК» у Google. */
const ALLOW = /permission_allow_foreground_only_button$|permission_allow_button$/;
const ALWAYS = /allow_always_radio_button$/;

async function openGps() {
  for (let i = 0; i < 4; i++) {
    const ui = await screen(1500);
    const tile = ui.find(n => n.press && n.pkg === APP && n.w < width * 0.6 && (n.desc === "GPS" || n.words.includes("GPS")));
    if (tile) { press(tile); return screen(1500); }
    shell(`input swipe ${width / 2} ${Math.round(height * 0.7)} ${width / 2} ${Math.round(height * 0.35)} 300`);
  }
  return [];
}

/** Как человек: плитка «GPS», переключатель, «Разрешаю», окна системы. */
async function turnOn() {
  let ui = await openGps();
  const track = ui.find(n => n.id.endsWith("gps-track"));
  if (!track) { trouble("нет переключателя слежения", ["GPS"], ui.map(n => n.text).filter(Boolean).join("\n")); return false; }
  press(track);
  let chosen = false;
  for (let i = 0; i < 25; i++) {
    ui = await screen(800);
    if (ui.some(n => n.text === "Слежение работает")) { shot(["слежение включено"]); return true; }
    const button = ui.find(n => n.press && n.pkg === APP && name(n).startsWith("Разрешаю"))
      ?? ui.find(n => ALLOW.test(n.id))
      ?? ui.find(n => n.pkg === "com.google.android.gms" && n.id === "android:id/button1");
    const always = ui.find(n => ALWAYS.test(n.id));
    if (!button && !always) continue;
    shot(["вопрос", name(button ?? always)]);
    // «Разрешить всегда» — страница настроек: выбрал и вернулся сам.
    if (always) { if (chosen) back(); else press(always); chosen = true; } else press(button);
  }
  shot(["не включилось"]);
  trouble("слежение не включилось", ["GPS"], ui.map(n => n.text).filter(Boolean).join("\n"));
  return false;
}

const sleepScreen = () => { shell("input keyevent 3"); shell("input keyevent 223"); };
const wakeScreen = async () => { shell("input keyevent 224"); await sleep(800); shell("wm dismiss-keyguard"); await sleep(1200); };

async function swipeAway() {
  await wakeScreen();
  shell("input keyevent 187");
  await sleep(2500);
  shot(["недавние"]);
  shell(`input swipe ${width / 2} ${Math.round(height * 0.5)} ${width / 2} ${Math.round(height * 0.03)} 200`);
  await sleep(2500);
  const left = shell("dumpsys activity recents").split("\n").some(l => /Recent #\d+/.test(l) && l.includes(APP));
  say(left ? "  ? приложение осталось в недавних" : "  приложение смахнули");
}

// ── Поездка ────────────────────────────────────────────────────────────

console.log(`::group::Слежение, роль ${process.argv[2]}`);
const first = await signIn();
let on = false;
if (first) {
  // Вход раздал разрешения сам, а человек проходит через окна системы.
  for (const p of ["ACCESS_BACKGROUND_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]) shell(`pm revoke ${APP} android.permission.${p}`);
  await start();
  go();
  const wheels = setInterval(go, 3000);
  on = await turnOn();
  if (on) {
    const service = shell(`dumpsys activity services ${APP}`);
    if (!/LocationTaskService/.test(service) || !/isForeground=true/.test(service)) trouble("нет службы слежения", ["GPS", "включили"], service.slice(0, 4000));
    if (!shell("dumpsys notification --noredact").includes("Слежение включено")) trouble("нет уведомления о слежении", ["GPS", "включили"], "Человек не видит, что за ним следят, а система закрывает службу без уведомления.");
    keep("location.txt", shell("dumpsys location"));

    // На зарядке телефон не засыпает — в кармане он не на зарядке.
    shell("dumpsys battery unplug");
    sleepScreen();
    await ride("экран погашен", 8);
    await fell(["слежение", "экран погашен"]);

    sleepScreen();
    adb("reverse", "--remove", "tcp:3100");
    await ride("связи нет", 6);
    adb("reverse", "tcp:3100", "tcp:3100");
    await fell(["слежение", "связи нет"]);

    await swipeAway();
    sleepScreen();
    await ride("смахнули из недавних", 8);

    await wakeScreen();
    await start();
    const ui = await openGps();
    shot(["вернулись", "GPS"]);
    say(`На экране: ${ui.map(n => n.text).filter(t => /Слежение|Последняя|Не отправлено|\d\d:\d\d/.test(t)).join(" | ")}`);
    await sleep(MINUTE / 2);
    clearInterval(wheels);

    const all = points();
    const table = all.map(p => `${new Date(p.t).toISOString().slice(11, 19)}  точность ${Math.round(p.accuracy)} м, мимо на ${p.off} м, до сервера ${p.late} с`).join("\n");
    say(table);
    for (const { what, from, to } of legs) {
      const good = all.filter(p => p.t >= from && p.t <= to && p.accuracy <= ROUGH_M);
      const times = [from, ...good.map(p => p.t), to];
      const silent = Math.max(...times.slice(1).map((t, i) => t - times[i])) / MINUTE;
      say(`${what}: годных точек ${good.length}, дольше всего молчали ${silent.toFixed(1)} мин`);
      if (silent > SILENT_MIN) trouble(`следа нет ${Math.round(silent)} мин`, ["слежение", what], table);
    }
    const astray = all.filter(p => p.accuracy <= ROUGH_M && p.off > 300);
    if (astray.length > 0) trouble("точки не там, где был телефон", ["слежение"], table);
    keep("jobs.txt", shell(`dumpsys jobscheduler ${APP}`));
    keep("log.txt", shell("logcat -d -v time -t 3000 *:W"));
  } else clearInterval(wheels);
}
finish(on);

#!/usr/bin/env node
/**
 * Карта «Слежения» раз за разом: телефон «с холода» запускает приложение,
 * открывает карту и листает экран, пока она ещё грузится.
 *
 * ── Зачем ──────────────────────────────────────────────────────────────
 *
 * Карта — страница со своим движком внутри приложения, и первый её запуск — самое
 * тяжёлое, что приложение делает. В обходе (android-walk.mjs) оно однажды закрылось
 * именно тут, без записи о падении: редкое одним заходом не поймать.
 *
 *   node scripts/android-map.mjs supervisor <папка для снимков>
 *
 * Нужны эмулятор и сервер, как у обхода.
 */
import { job, openTab } from "./android/day.mjs";
import { APP, fell, finish, height, say, shell, shot, signIn, sleep, start, troubles, width } from "./android/phone.mjs";

const ROUNDS = 12;

/** Дольше всего без единого кадра, в секундах: столько приложение не отвечало бы на касание. */
function stood(since) {
  const lines = shell(`logcat -d -v time -T '${since}' --pid=$(pidof ${APP}) -s Choreographer`);
  return Math.max(0, ...[...lines.matchAll(/Skipped (\d+) frames/g)].map(m => Number(m[1]))) / 60;
}

console.log("::group::Карта раз за разом");
const first = await signIn();
const pauses = [];
for (let round = 1; first && round <= ROUNDS; round++) {
  const what = `карта, раз ${round}`;
  await job(what, async () => {
    shell(`am force-stop ${APP}`);
    // Всё с диска заново, как после включения телефона, а карта — как в первый раз после установки.
    shell(`su 0 rm -rf /data/data/${APP}/app_webview /data/data/${APP}/cache/WebView`);
    shell("su 0 sh -c 'sync; echo 3 > /proc/sys/vm/drop_caches'");
    await start();
    const since = shell("date '+%m-%d %H:%M:%S.000'").trim();
    await openTab("Слежение");
    for (const [from, to] of [[0.72, 0.28], [0.72, 0.28], [0.28, 0.72], [0.28, 0.72]]) { shell(`input swipe ${width / 2} ${Math.round(height * from)} ${width / 2} ${Math.round(height * to)} 220`); await sleep(350); }
    // Обход в эту минуту читает экран: на живой карте чтение ждёт покоя и нагружает её ещё.
    shell("uiautomator dump /sdcard/map.xml >/dev/null 2>&1; rm -f /sdcard/map.xml");
    await sleep(5000);
    if (await fell([what])) return;
    shot([what]);
    pauses.push(stood(since));
    say(`  дольше всего окно стояло ${pauses.at(-1).toFixed(1)} с`);
  });
}
say(`Карта: открывали ${ROUNDS} раз, не вышло ${troubles.length}; дольше всего окно стояло ${Math.max(0, ...pauses).toFixed(1)} с`);
finish(first !== null);

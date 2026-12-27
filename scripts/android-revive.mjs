#!/usr/bin/env node
/**
 * Телефон закрыл приложение сам — на настоящем Android: пока человек едет, точки идут
 * и без окна, приложение после этого открывается, и слежение идёт дальше.
 *
 * ── Зачем ─────────────────────────────────────────────────────────────
 *
 * Памяти телефону не хватает каждый день, и закрывает он приложение молча. Следующая
 * точка запускает код сама, а если открыть приложение в эти секунды, библиотека
 * забывала, кому отдавать остальные: переключатель горит, карта у руководителя пустая
 * (src/lib/keep-listening.ts). В поездке (android-track.mjs) этого не видно: там
 * приложение никто не закрывает.
 *
 * Едет человек с навигатором (scripts/android/navigator): закрытое приложение будит
 * круг (src/lib/wake-circle.ts), а сторожат его службы Google — по местам, которые
 * телефон узнаёт и без нас: от вышек, Wi-Fi и других программ. У эмулятора ни вышек, ни
 * Wi-Fi, и без навигатора он стоял бы для них на месте, сколько бы ни проехал.
 *
 * И работать такое приложение обязано, как любое другое: окно в нём приходит к коду,
 * который уже давно живёт без окна, — поэтому тут же берём заказ и открываем камеру. А
 * открыться — там, где его закрыли: место при этом читает код, начавшийся без окна.
 *
 *   node scripts/android-revive.mjs agent <папка для снимков>
 *
 * Нужны эмулятор, сервер и DATABASE_URL — как у поездки.
 */
import { came, job, opened, openCamera, openTab, order } from "./android/day.mjs";
import { go, sleepScreen, turnOn, wakeScreen } from "./android/gps.mjs";
import { APP, back, byId, finish, front, keep, ROLE, say, screen, see, shell, shot, signIn, sleep, start, tap, trouble } from "./android/phone.mjs";
import { fullStock, newOrders, pointsSince } from "./android/server.mjs";

const MINUTE = 60_000;
/** Обещано «в пути — раз в две минуты»; столько молчать уже нельзя. */
const SILENT_MIN = 5;
/** Столько раз в минуту место спрашивать незачем: раз в две минуты да несколько раз, пока код запускается. */
const OFTEN = 6;
const NAVIGATOR = "uz.walk.navigator";

/** Что телефон записал о нашем коде: кто его запускал, кончались ли задачи, когда открыли окно. */
const journal = () => shell("logcat -d -v time | grep -E 'TaskService|Geofenc|BridgelessReact|ActivityManager.*warehousepro' | tail -n 4000");

/** Первая точка, снятая после этого мгновения: через сколько минут дошла. Не дошла — null. */
async function point(since, minutes) {
  while (pointsSince(since) === 0) {
    if (Date.now() - since > minutes * MINUTE) return null;
    await sleep(2000);
  }
  return (Date.now() - since) / MINUTE;
}

/** Телефон в кармане, точки идут. Первые секунды не в счёт: то, что было в пути, дойдёт и у замолчавшего. */
async function follows(what) {
  sleepScreen();
  await sleep(15_000);
  const took = await point(Date.now(), SILENT_MIN);
  if (took === null) trouble(`слежение замолчало: за ${SILENT_MIN} мин ни одной точки`, [what], journal().split("\n").slice(-60).join("\n"));
  else say(`  точка через ${took.toFixed(1)} мин`);
}

/** Открыть и увидеть страницу, на которой закрыли: код, запущенный без окна, обязан показать и экран. */
async function opens(what, page) {
  await wakeScreen();
  await start();
  const there = await see(byId(page), 60);
  shot([what]);
  if (there) return;
  if (!(await opened(5))) throw new Error("приложение не открылось");
  trouble("открылось не там, где закрыли", [what], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
}

/** Заказ — до базы, камера — туда и обратно. Кончается на анкете нового магазина. */
async function works(what) {
  const had = newOrders().length;
  await order(what, new Set());
  await came(`${what}: заказ`, () => newOrders().length > had, 40);
  await openTab("Магазины");
  await tap("Новый магазин", n => n.desc === "Новый магазин");
  if (!(await see(byId("shop-name")))) throw new Error("анкета не открылась");
  const born = shell(`pidof ${APP}`).trim();
  const camera = await openCamera();
  shot([what, camera ? "камера открыта" : "камера упала"]);
  for (let i = 0; camera && i < 5 && front() !== APP; i++) { back(); await sleep(1500); }
  if (front() !== APP) return start();
  // Два гигабайта памяти: пока на экране камера, телефон закрывает и нас. Как это переживает анкета, смотрят заказы.
  if (shell(`pidof ${APP}`).trim() !== born) return say("  ? из-под камеры приложение закрыл сам телефон");
  if (await see(byId("shop-name"), 30)) say("  из камеры вернулись в анкету");
  else trouble("после камеры анкеты нет", [what], (await screen()).map(n => n.text).filter(Boolean).join("\n"));
}

const POST = "expo.modules.taskManager.TaskBroadcastReceiver";
/**
 * Закрыть приложение, как закрывает Android, и принести ему точку — той же посылкой,
 * какой её приносит система. А если сказано, ещё и открыть: через столько секунд после
 * запуска кода, а 0 — сразу за посылкой, пока код только запускается. Всё одной
 * командой на самом телефоне: опасное место длится секунды, и дорога через adb съела бы их.
 */
function revive(what, openAfter = null) {
  const open = `am start -n ${APP}/.MainActivity > /dev/null`;
  const answer = shell([
    // Поднимет его телефон сам или нет, к этому времени неизвестно: закрывать может быть и нечего.
    `was=$(pidof ${APP} || echo нет); now="$(date +'%m-%d %H:%M:%S.000')"`,
    `su 0 kill -9 $was; sleep 0.5; [ "$(pidof ${APP})" = "$was" ] && echo жив && exit`,
    `su 0 am broadcast -n ${APP}/${POST} -a ${POST} -d '?appId=${APP}&taskName=background-location-task' > /dev/null`,
    ...(openAfter === 0 ? [open] : []),
    `until logcat -d -T "$now" | grep -q 'Loading JS Bundle'; do [ $SECONDS -gt 40 ] && exit; sleep 0.1; done`,
    ...(openAfter ? [`sleep ${openAfter}; ${open}`] : []),
    "echo поднялся",
  ].join("; "));
  if (!answer.includes("поднялся")) trouble(answer.includes("жив") ? "приложение не закрылось" : "точка не подняла приложение", [what], journal().split("\n").slice(-60).join("\n"));
}

console.log("::group::Приложение закрыл сам телефон");
// Журнал мал, и Android первыми выбрасывает из него строки самого разговорчивого — нашего приложения.
shell("logcat -G 16M");
fullStock();
if (await signIn()) {
  go();
  const wheels = setInterval(go, 3000);
  if (await job("слежение включено", turnOn)) {
    // На зарядке телефон не засыпает — в кармане он не на зарядке.
    shell("dumpsys battery unplug");
    await job("точки идут", () => follows("слежение включено"));

    await job("телефон закрыл приложение, человек едет с навигатором", async () => {
      await wakeScreen();
      shell(`am start -n ${NAVIGATOR}/.Main > /dev/null`);
      await sleep(10_000);
      if (front() !== NAVIGATOR) throw new Error("навигатор не открылся");
      const since = shell("date +'%m-%d %H:%M:%S.000'").trim();
      shell(`su 0 kill -9 $(pidof ${APP})`);
      const closed = Date.now();
      for (const which of ["первой", "второй"]) {
        if ((await point(Date.now(), SILENT_MIN)) === null) {
          trouble(`закрытое приложение молчит: ${which} точки нет ${SILENT_MIN} мин`, ["навигатор"], journal().split("\n").slice(-80).join("\n"));
          break;
        }
        say(`  приложение закрыто, точка через ${((Date.now() - closed) / MINUTE).toFixed(1)} мин`);
      }
      // Поднятое телефоном приложение снимало место каждые две секунды и сажало батарею (keepPace в src/backgroundLocation.ts).
      const asked = Number(shell(`logcat -d -T '${since}' | grep -c "Handling intent with task name 'background-location-task'"`));
      const minutes = (Date.now() - closed) / MINUTE;
      say(`  место приходило ${asked} раз за ${minutes.toFixed(1)} мин`);
      if (asked > OFTEN * minutes) trouble(`место снимается без перерыва: ${asked} раз за ${minutes.toFixed(1)} мин`, ["навигатор"], journal().split("\n").slice(-80).join("\n"));
      // Кто кого будил и где Google держит круг: второй раз этот телефон не поднять.
      keep("circle.txt", shell("dumpsys activity service com.google.android.gms/com.google.android.location.internal.GoogleLocationManagerService"));
      shell(`am force-stop ${NAVIGATOR}`);
    });
    await job("точка подняла код, а открыли позже", async () => {
      revive("открыли позже");
      await sleep(20_000);
      await opens("открыли позже", "gps-track");
      await works("открыли позже");
      await follows("открыли позже");
    });
    for (const after of [0, 1, 2.5]) {
      const what = `открыли, пока точка уходила: через ${after} с`;
      await job(what, async () => {
        // Экран уже горит: человек достал телефон раньше, чем нажал на значок.
        await wakeScreen();
        revive(what, after);
        await opens(what, "shop-name");
        await follows(what);
      });
    }
  }
  clearInterval(wheels);
  keep("tasks.txt", journal());
  keep("log.txt", shell("logcat -d -v time -t 3000 *:W"));
}
finish(true);

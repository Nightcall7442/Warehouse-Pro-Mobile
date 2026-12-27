/**
 * Слежение на телефоне: включить его пальцем, убрать телефон в карман и поехать.
 * Общее у поездки (android-track.mjs) и новой версии (android-selfupdate.mjs).
 */
import { adb, APP, back, byId, height, inside, name, press, say, screen, see, shell, shot, sleep, trouble, width } from "./phone.mjs";

// ── Дорога ─────────────────────────────────────────────────────────────

/** Где телефон был на самом деле: с этим сверяются точки. */
export const road = [];
let at = { lat: 41.2995, lng: 69.2401 };
let stuck = false;
export const startFrom = place => { at = place; };
/** Тридцать метров на северо-восток раз в три секунды — 36 км/ч. */
export function go() {
  const m = 30 / Math.SQRT2;
  at = { lat: at.lat + m / 111_320, lng: at.lng + m / (111_320 * Math.cos(at.lat * Math.PI / 180)) };
  try { adb("emu", "geo", "fix", at.lng.toFixed(6), at.lat.toFixed(6)); } catch (e) { if (!stuck) trouble("эмулятор не едет", ["слежение"], String(e)); stuck = true; }
  road.push({ t: Date.now(), ...at });
}

export const sleepScreen = () => { shell("input keyevent 3"); shell("input keyevent 223"); };
export const wakeScreen = async () => { shell("input keyevent 224"); await sleep(800); shell("wm dismiss-keyguard"); await sleep(1200); };

// ── Переключатель ──────────────────────────────────────────────────────

/** Кнопки окон системы: «При использовании приложения», «Разрешить всегда», «ОК» у Google. */
const ALLOW = /permission_allow_foreground_only_button$|permission_allow_button$/;
const ALWAYS = /allow_always_radio_button$/;

export async function openGps() {
  for (let i = 0; i < 4; i++) {
    const ui = await screen(1500);
    // Отсюда приложение и закрыли — здесь оно и открылось.
    if (ui.some(byId("gps-track"))) return ui;
    const tile = ui.find(n => n.press && n.pkg === APP && n.w < width * 0.6 && (n.desc === "GPS" || n.words.includes("GPS")));
    if (tile) { press(tile); return screen(1500); }
    shell(`input swipe ${width / 2} ${Math.round(height * 0.7)} ${width / 2} ${Math.round(height * 0.35)} 300`);
  }
  return [];
}

/** Как человек: плитка «GPS», переключатель, «Разрешаю», окна системы. */
export async function turnOn() {
  let ui = await openGps();
  // Пока согласие читается с диска, переключатель есть, но не нажимается.
  const track = await see(n => n.press && byId("gps-track")(n));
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
    if (!button && !always) {
      const same = i % 8 === 7 && ui.find(n => n.press && byId("gps-track")(n));
      if (same) { say("  ? переключатель не ответил, нажимаем ещё раз"); shot(["переключатель не ответил"]); inside(`не ответил ${i}`); press(same); }
      continue;
    }
    shot(["вопрос", name(button ?? always)]);
    // «Разрешить всегда» — страница настроек: выбрал и вернулся сам.
    if (always) { if (chosen) back(); else press(always); chosen = true; } else press(button);
  }
  shot(["не включилось"]);
  trouble("слежение не включилось", ["GPS"], ui.map(n => n.text).filter(Boolean).join("\n"));
  return false;
}

/**
 * Дела человека на настоящем телефоне: общее у рабочего дня агента
 * (android-work.mjs) и рейса курьера (android-courier.mjs).
 */
import { APP, back, fell, name, press, say, screen, shell, shot, sleep, start, tabsOf, trouble } from "./phone.mjs";

/** Пока приложение открыто, накопленное пробует уйти раз в полминуты, потом в минуту, в две. */
export const PATIENT_S = 150;

/** Дождаться, пока на сервере станет так. */
export async function came(what, ready, seconds) {
  const until = Date.now() + seconds * 1000;
  while (!ready()) {
    if (Date.now() > until) { trouble(`не дошло до сервера за ${seconds} с`, [what], (await screen()).map(n => n.text).filter(Boolean).join("\n")); shot([what, "не дошло"]); return false; }
    await sleep(2000);
  }
  say(`  на сервере: ${what}`);
  return true;
}

/** Дело от начала до конца. Застряли — беда с тем, что было на экране, и следующее дело с чистого листа. */
export async function job(what, work) {
  say(what);
  try { return await work(); }
  catch (e) {
    const ui = await screen();
    if (await fell([what], ui)) return;
    shot([what, "застряли"]);
    trouble(`застряли: ${e.message}`, [what], ui.map(n => n.text).filter(Boolean).join("\n"));
    // Открытая анкета с вопросом «Выйти без сохранения?» держала бы и следующее дело.
    shell(`am force-stop ${APP}`);
    await start();
  }
}

/** У вкладки бывает счётчик, поэтому по началу подписи. */
export async function openTab(title, tries = 20) {
  for (let i = 1; i <= tries; i++) {
    const tab = tabsOf(await screen(600)).find(n => name(n).startsWith(title));
    if (tab) return press(tab);
    // Вкладок нет — это страница поверх них.
    if (i % 5 === 0) back();
  }
  throw new Error(`на экране нет вкладки «${title}»`);
}

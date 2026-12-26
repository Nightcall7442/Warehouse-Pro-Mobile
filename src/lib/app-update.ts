/**
 * Новая версия приезжает сама.
 *
 * Приложение раздают файлом, и исправление доходило до человека, только когда он
 * ставил файл руками, — а ставят не все и не сразу. Теперь код, картинки и слова
 * телефон скачивает сам и включает при следующем запуске. Разрешения, значок и
 * родные библиотеки так не приезжают: для них нужен новый APK, и об этом
 * напоминает src/__tests__/native-part.test.ts. Выпускает обновление
 * scripts/publish-update.mjs.
 *
 * При запуске спрашивает сама библиотека. Но со слежением приложение живёт
 * сутками и заново не запускается — поэтому спрашиваем и при возвращении в него.
 */
import * as Updates from "expo-updates";

/** Чаще незачем: в приложение возвращаются сотню раз за день. */
const EVERY_MS = 60 * 60_000;
/** Запустить могли в подвале, без связи, — первый раз переспрашиваем скоро. */
const FIRST_MS = 5 * 60_000;
let askedAt = Date.now() - EVERY_MS + FIRST_MS;

export type UpdateAnswer = "new" | "latest" | "offline";

async function ask(): Promise<UpdateAnswer> {
  try {
    const found = await Updates.checkForUpdateAsync();
    // Отозвать неудачное обновление — тоже новость: телефон вернётся к тому, что в APK.
    const got = found.isAvailable || found.isRollBackToEmbedded ? await Updates.fetchUpdateAsync() : null;
    askedAt = Date.now();
    return got?.isNew || got?.isRollBackToEmbedded ? "new" : "latest";
  } catch {
    // Время не отмечаем: появится связь — спросим при первом же возвращении.
    return "offline";
  }
}

let asking: Promise<UpdateAnswer> | null = null;

/** Спросить и, если вышла новая, скачать. Включать — дело человека (hooks/useAppUpdate). */
export function lookForUpdate(): Promise<UpdateAnswer> {
  asking ??= ask().finally(() => { asking = null; });
  return asking;
}

/** Вернулись в приложение: молча, и не чаще раза в час. */
export function lookIfDue(): void {
  if (Date.now() - askedAt >= EVERY_MS) void lookForUpdate();
}

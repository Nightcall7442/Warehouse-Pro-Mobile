/**
 * Снимок, которому ждать связи, — в папке приложения.
 *
 * Камера отдаёт ссылку на файл в своём кэше, а кэш телефон чистит сам, когда
 * кончается место: визит, снятый утром в подвале, к вечеру уходил без фото.
 */
import * as FileSystem from "expo-file-system/legacy";

let last = 0;

/** Копия снимка. Не вышло — остаётся ссылка на кэш: это лучше, чем ничего. */
export async function keepPhoto(uri: string, what: "shop" | "visit" | "report"): Promise<string> {
  const dir = FileSystem.documentDirectory;
  if (!dir || uri.startsWith(dir)) return uri;
  // Два снимка подряд попадают в одну миллисекунду — второй затёр бы первый.
  last = Math.max(Date.now(), last + 1);
  const to = `${dir}${what}-${last}.jpg`;
  try { await FileSystem.copyAsync({ from: uri, to }); return to; }
  catch { return uri; }
}

/**
 * Где копия лежит сейчас.
 *
 * iPhone после обновления программы переносит её папку, и записанный утром путь
 * ведёт в пустоту. Имя файла остаётся прежним.
 */
export function photoNow(uri: string): string {
  const dir = FileSystem.documentDirectory;
  const name = /\/Documents\/((?:shop|visit|report)-\d+\.jpg)$/.exec(uri)?.[1];
  return dir && name ? `${dir}${name}` : uri;
}

/** Удаляется только своя копия: кэш камеры не наш. */
export function dropPhoto(uri: string | undefined): void {
  const dir = FileSystem.documentDirectory;
  const file = uri && photoNow(uri);
  if (file && dir && file.startsWith(dir)) FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
}

/** Черновик живёт сутки, запись в очереди держит свои снимки сама; старше трёх суток ничей снимок уже не нужен. */
const ORPHAN_MS = 3 * 24 * 60 * 60 * 1000;

/** Убрать снимки брошенных черновиков. used — снимки, которые ещё ждут отправки. */
export async function sweepPhotos(used: readonly (string | undefined)[]): Promise<void> {
  const dir = FileSystem.documentDirectory;
  if (!dir) return;
  const needed = new Set(used.flatMap(uri => (uri ? [photoNow(uri)] : [])));
  try {
    for (const name of await FileSystem.readDirectoryAsync(dir)) {
      const taken = Number(/^(?:shop|visit|report)-(\d+)\.jpg$/.exec(name)?.[1]);
      if (Date.now() - taken > ORPHAN_MS && !needed.has(dir + name)) dropPhoto(dir + name);
    }
  } catch { /* папка не читается — уборка подождёт */ }
}

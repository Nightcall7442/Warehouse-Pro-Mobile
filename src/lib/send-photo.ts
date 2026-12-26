import { AppState } from "react-native";
import { uploadFile } from "../api";
import { photoNow } from "./keep-photo";

/** Файл → его ссылка на сервере, уже полученная или в пути. */
const uploads = new Map<string, Promise<string | null>>();

/**
 * Пауза перед новой попыткой — пока приложение на экране.
 *
 * У свёрнутого часы стоят: пауза кончилась бы, только когда его откроют, а за
 * снимком стояли бы и отметки, и заказы, и оплаты. Не вышло в кармане — снимок
 * остаётся файлом, и очередь пробует снова со следующей точкой.
 */
const pauseOnScreen = (ms: number) => new Promise<boolean>(resolve => {
  if (AppState.currentState === "background") { resolve(false); return; }
  const end = (again: boolean) => { clearTimeout(timer); sub.remove(); resolve(again); };
  const timer = setTimeout(() => end(true), ms);
  const sub = AppState.addEventListener("change", now => { if (now === "background") end(false); });
});

/**
 * Снимок — на сервер: ссылка, или null, если файл на телефоне уже не прочесть.
 *
 * Снимок начинает ехать, пока человек дописывает остальное, а очередь берётся
 * за тот же файл, когда он нажал «Готово». Второй раз по слабой связи он не
 * едет: очередь дожидается первого и берёт его ссылку.
 *
 * @param before Зовётся прямо перед запросом: ключ подставляется в этот миг, и
 *               очередь сверяет, тот ли человек ещё вошёл.
 */
export function sendPhoto(uri: string, folder: "shops" | "visits", before?: () => void): Promise<string | null> {
  const file = photoNow(uri);
  const known = uploads.get(file);
  if (known) return known;
  const upload = (async () => {
    let dataUrl: string;
    try {
      // require: выбор магазина в заказе читает очередь магазинов, и экран заказа
      // тянул бы за собой нативный модуль обработки снимков.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { preparePhoto } = require("./prepare-photo") as typeof import("./prepare-photo");
      ({ dataUrl } = await preparePhoto(file));
    } catch { return null; }
    before?.();
    return uploadFile(dataUrl, folder, pauseOnScreen);
  })();
  uploads.set(file, upload);
  const forget = () => { uploads.delete(file); };
  // Не доехал — следующая попытка начнёт заново.
  upload.then(url => { if (!url) forget(); }, forget);
  return upload;
}

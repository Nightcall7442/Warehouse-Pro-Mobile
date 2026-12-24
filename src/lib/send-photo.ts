import { uploadFile } from "../api";
import { photoNow } from "./keep-photo";

/** Файл → его ссылка на сервере, уже полученная или в пути. */
const uploads = new Map<string, Promise<string | null>>();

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
    return uploadFile(dataUrl, folder);
  })();
  uploads.set(file, upload);
  const forget = () => { uploads.delete(file); };
  // Не доехал — следующая попытка начнёт заново.
  upload.then(url => { if (!url) forget(); }, forget);
  return upload;
}

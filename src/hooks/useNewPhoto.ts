import { useCallback, useRef, useState } from "react";
import { uploadFile } from "../api";
import { errorText } from "../lib/error-text";
import { preparePhoto } from "../lib/prepare-photo";
import { isRetryableError } from "../store/offline";
import { notify } from "../store/toast";
import { useT } from "../i18n";

/**
 * Снимок к тому, чего на сервере ещё нет.
 *
 * Виден сразу, грузится следом, пока заполняют остальное. Раньше между
 * съёмкой и появлением картинки не было ничего: на слабой связи человек решал,
 * что не вышло, и сохранял магазин без фото. Сорвалась загрузка — снимок
 * остаётся файлом и уходит вместе с карточкой.
 */
export function useNewPhoto(kind: "shops") {
  const t = useT();
  const [photo, setPhoto] = useState<{ uri: string; url?: string; loading: boolean } | null>(null);
  const job = useRef<{ uri: string; url: Promise<string> } | null>(null);

  const load = useCallback((uri: string) => {
    const url = (async () => uploadFile((await preparePhoto(uri)).dataUrl, kind))();
    const mine = { uri, url };
    job.current = mine;
    setPhoto({ uri, loading: true });
    url.then(
      link => { if (job.current === mine) setPhoto({ uri, url: link, loading: false }); },
      (e: unknown) => {
        if (job.current !== mine) return;
        job.current = null;
        if (isRetryableError(e)) {
          setPhoto({ uri, loading: false });
          notify.info(t("Нет связи — фото осталось на телефоне и уйдёт вместе с магазином", "Aloqa yo'q — rasm telefonda qoldi va do'kon bilan birga yuboriladi"));
        } else {
          setPhoto(null);
          notify.error(errorText(e));
        }
      },
    );
    return url;
  }, [kind, t]);

  const clear = useCallback(() => { job.current = null; setPhoto(null); }, []);
  /** Адрес на сервере: идущую загрузку дожидаемся, сорвавшуюся пробуем ещё раз. */
  const link = useCallback(async (): Promise<string | undefined> => {
    if (!photo) return undefined;
    return photo.url ?? (job.current?.uri === photo.uri ? job.current.url : load(photo.uri));
  }, [photo, load]);

  return { photo, load, clear, link };
}

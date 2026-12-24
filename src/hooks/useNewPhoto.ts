import { useCallback, useRef, useState } from "react";
import { errorText } from "../lib/error-text";
import { keepPhoto } from "../lib/keep-photo";
import { isRetryableError } from "../lib/send-error";
import { sendPhoto } from "../lib/send-photo";
import { notify } from "../store/toast";
import { useT } from "../i18n";

/**
 * Снимок к магазину, которого на сервере ещё нет.
 *
 * Виден сразу, грузится следом, пока заполняют остальное. Раньше между съёмкой
 * и появлением картинки не было ничего: на слабой связи человек решал, что не
 * вышло, и сохранял магазин без фото. Сорвалась загрузка — снимок остаётся
 * файлом и уходит вместе с карточкой.
 */
export function useNewPhoto(start: { uri: string; url?: string } | null = null) {
  const t = useT();
  const [photo, setPhoto] = useState<{ uri: string; url?: string; loading: boolean } | null>(start && { ...start, loading: false });
  /** О каком снимке речь: прежний мог доехать или сорваться уже после замены. */
  const current = useRef<string | null>(null);

  const load = useCallback(async (picked: string) => {
    const uri = await keepPhoto(picked, "shop");
    current.current = uri;
    setPhoto({ uri, loading: true });
    try {
      const url = await sendPhoto(uri, "shops");
      if (current.current !== uri) return;
      if (url) { setPhoto({ uri, url, loading: false }); return; }
      setPhoto(null);
      notify.error(t("Снимок не открылся — сделайте ещё раз", "Rasm ochilmadi — qaytadan oling"));
    } catch (e) {
      if (current.current !== uri) return;
      if (isRetryableError(e)) {
        setPhoto({ uri, loading: false });
        notify.info(t("Нет связи — фото осталось на телефоне и уйдёт вместе с магазином", "Aloqa yo'q — rasm telefonda qoldi va do'kon bilan birga yuboriladi"));
      } else {
        setPhoto(null);
        notify.error(errorText(e));
      }
    }
  }, [t]);

  const clear = useCallback(() => { current.current = null; setPhoto(null); }, []);

  return { photo, load, clear };
}

import { useState, useEffect } from "react";
import { Image, View, type ImageStyle, type ViewStyle, type StyleProp } from "react-native";
import { focusManager, onlineManager } from "@tanstack/react-query";
import Feather from "@expo/vector-icons/Feather";
import { SecureStore } from "../storage";
import { API_BASE } from "../api";
import { useThemeColors } from "../store/theme";

/*
  Картинка из защищённой части сервера.

  ── Токен уходит заголовком, а не в адресе ──────────────────────────────────

  Раньше он дописывался к ссылке: `…/api/photos/shop/12?token=…`. Адреса
  оседают в журналах веб-сервера, обратных прокси и в заголовке Referer —
  сессия агента утекала туда целиком и жила там столько, сколько хранятся
  журналы. Заголовок в такие журналы не попадает. React Native передаёт
  заголовки источника картинки и на iOS, и на Android.

  ── Одно чтение хранилища на все картинки ───────────────────────────────────

  Защищённое хранилище — не переменная в памяти: прокрутка сетки товаров
  дёргала связку ключей на каждую плитку, и на дешёвом телефоне это видно по
  рывкам. Здесь хранится ОБЕЩАНИЕ, а не строка: одновременно смонтированные
  картинки ждут одно и то же чтение вместо десяти параллельных.

  Сбрасывается оно там же, где картинка не открылась: вход могли продлить, а
  вошедший — смениться. Ключ оказался другим — картинка пробует ещё раз с ним;
  раньше она оставалась серой до перезапуска, а с ней и вся сетка товаров.

  ── Не открылась — не навсегда ──────────────────────────────────────────────

  Серой плитка становилась и от минутного обрыва. Связь вернулась или человек
  вернулся в приложение — пробует снова.

  ── Картинка по размеру места ───────────────────────────────────────────────

  Снимок 1600 px раскрывался в памяти целиком ради плитки в палец: восемь
  мегабайт на штуку, и на телефоне с двумя гигабайтами приложение закрывалось
  посреди каталога. resizeMethod="resize" читает его сразу под нужный размер.

  ── Внешние ссылки хранилища не трогают ─────────────────────────────────────

  Ссылка на чужой сервер и строка data: токена не требуют — читать ради них
  связку ключей незачем, и это заодно убирает лишний кадр ожидания.
*/
let tokenPromise: Promise<string | null> | null = null;
/** Что прочитано последним: десять картинок, не открывшихся разом, перечитывают хранилище один раз. */
let tokenNow: string | null | undefined;

function sessionToken(): Promise<string | null> {
  const reading: Promise<string | null> = tokenPromise
    ?? SecureStore.getItemAsync("session_token").catch(() => null).then((t: string | null) => (tokenNow = t));
  tokenPromise = reading;
  return reading;
}

/** Забыть прочитанный токен: следующая картинка возьмёт свежий. */
function forgetToken(): void {
  tokenPromise = null;
  tokenNow = undefined;
}

export function SecureImage({ uri, style, resizeMode, quiet }: {
  uri?: string | null;
  /** Под картинкой уже есть своё — буквы имени: не открылась, и заглушка поверх них не ложится. */
  quiet?: boolean;
  style?: StyleProp<ImageStyle>;
  resizeMode?: "cover" | "contain" | "stretch" | "center";
}) {
  /*
    Внешняя ссылка и пустая — чистые производные от uri, состояние им не нужно.
    Раньше их выставлял эффект, то есть уже ПОСЛЕ кадра: внешняя картинка один
    кадр не показывалась вовсе, и в списке товаров это читалось как моргание.
  */
  const direct = !!uri && /^(https?|data|file|content):/.test(uri);

  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const colors = useThemeColors();
  const broken = !!uri && failedUri === uri;

  useEffect(() => {
    if (!broken) return;
    const again = (on: boolean) => { if (on) setFailedUri(null); };
    const offs = [onlineManager.subscribe(again), focusManager.subscribe(again)];
    return () => { for (const off of offs) off(); };
  }, [broken]);

  useEffect(() => {
    if (!uri || direct) return;
    let cancelled = false;
    (async () => {
      // Токена нет — пробуем открыть без него: сервер ответит 401, и место
      // займёт заглушка. Это лучше, чем ронять экран из-за чтения хранилища.
      const t = await sessionToken();
      if (!cancelled) setToken(t);
    })();
    return () => { cancelled = true; };
  }, [uri, direct]);

  if (!uri) return null;

  if (broken) {
    if (quiet) return null;
    return (
      <View style={[style as StyleProp<ViewStyle>, { alignItems: "center", justifyContent: "center" }]}>
        <Feather name="image" size={22} color={colors.text.muted} />
      </View>
    );
  }

  if (direct) {
    return (
      <Image
        source={{ uri }}
        style={style}
        resizeMode={resizeMode}
        resizeMethod="resize"
        onError={() => setFailedUri(uri)}
      />
    );
  }

  // Токен ещё читается — рисовать нечего: без заголовка запрос вернёт 401, и
  // неудача осядет в кэше картинок. Место держится, чтобы строка не прыгала.
  if (token === undefined) return <View style={style as StyleProp<ViewStyle>} />;

  const full = uri.startsWith("/") ? `${API_BASE}${uri}` : uri;

  return (
    <Image
      source={token ? { uri: full, headers: { Authorization: `Bearer ${token}` } } : { uri: full }}
      style={style}
      resizeMode={resizeMode}
      resizeMethod="resize"
      onError={() => {
        if (tokenNow === token) forgetToken();
        void sessionToken().then(fresh => { if (fresh !== token) setToken(fresh); else setFailedUri(uri); });
      }}
    />
  );
}

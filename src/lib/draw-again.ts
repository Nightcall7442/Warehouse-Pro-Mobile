/**
 * Экран, который телефон дорисовал наполовину, дорисовывается сам.
 *
 * Экран меняют двое, каждый из своего потока: программа (пришёл ответ, нажали кнопку) и
 * анимация, кадр за кадром. Изредка кадр, снятый до перемены, ложится после неё, и телефон
 * возвращает прошлый экран. Место уже нашлось, а кнопка всё крутит «Определить
 * местоположение»; товары пришли, а на их месте заготовки. Анимация на этом встаёт, и так
 * остаётся, пока человек не нажмёт что-нибудь ещё: на глаз — зависло.
 *
 * Ошибка в самой React Native. Исправлена 04.11.2026 («Prevent stale mounting revisions from
 * recreating removed views», facebook/react-native 4160322), но в 0.86 и 0.87 исправления нет,
 * а в APK она вшита. Зато следующую перемену телефон сверяет с тем, что на экране на самом
 * деле, и ставит на место всё сразу. Поэтому за каждой переменой, как только всё улеглось,
 * идёт ещё одна — пустая (components/DrawAgain).
 *
 * О переменах говорит сам React: так же его слушает отладчик. Спрашивает он об этом один раз,
 * когда загружается, а загружается раньше index.js, — потому metro.config.js ставит этот файл
 * первым, и брать отсюда React Native нельзя.
 *
 * Соберёте APK на React Native с этим исправлением — файл, DrawAgain и строка в
 * metro.config.js больше не нужны.
 */

/** Нажатие, появление и шторка к этому времени кончаются: спорить за экран уже некому. */
export const CALM_MS = 300;

let draw: (() => void) | null = null;
let empty = false;
let changedAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function look(): void {
  const left = changedAt + CALM_MS - performance.now();
  timer = left > 0 ? setTimeout(look, left) : null;
  if (timer === null) draw?.();
}

function changed(): void {
  // Пустая перемена за собой другой не тянет: иначе им не было бы конца.
  if (empty) { empty = false; return; }
  changedAt = performance.now();
  timer ??= setTimeout(look, CALM_MS);
}

/** Чем рисовать ещё раз. Возвращает, как перестать. */
export function whenCalm(again: () => void): () => void {
  draw = again;
  return () => { if (draw === again) draw = null; };
}

/** Эта перемена — та самая, пустая. */
export function emptyChange(): void {
  empty = true;
}

/** Слушать React. Отладчик уже слушает сам — его не трогаем. */
export function listen(): void {
  const all = globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
  all.__REACT_DEVTOOLS_GLOBAL_HOOK__ ??= { supportsFiber: true, inject: () => 1, onCommitFiberRoot: changed };
}

if (!__DEV__ && process.env.EXPO_OS !== "web") listen();

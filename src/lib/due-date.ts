/**
 * Дата обещанной доплаты — из того, что курьер набрал руками.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Поле «Когда обещал доплатить» — обычный ввод с подсказкой «ГГГГ-ММ-ДД»: ни
 * маски, ни проверки. Сервер же принимает строго `^\d{4}-\d{2}-\d{2}$`
 * (api/courier-router.ts). Курьер пишет «15.09.2026», как дату пишут у нас, и
 * получает отказ — уже после того, как отдал товар и взял часть денег. Без
 * сети отметка уходит в очередь, отказ приходит позже, а в списке
 * неотправленных текст ошибки не показывается: остаётся кнопка «Повтор»,
 * которая отправит ту же самую дату.
 *
 * ── Что делаем ──────────────────────────────────────────────────────────────
 *
 * Выбор даты календарём потребовал бы новой зависимости, поэтому принимаем
 * привычный «15.09.2026» и приводим сами. Разбираем три числа в любом из двух
 * порядков: если первое четырёхзначное — это уже ISO, иначе день-месяц-год.
 * Разделитель любой (точка, дробь, дефис, пробел) — курьер набирает как
 * привык.
 *
 * Проверка отдана date-fns, а не регулярному выражению: «31.02.2026» подходит
 * под любой шаблон вида ДД.ММ.ГГГГ, но такой даты не существует, и сервер
 * примет её молча.
 */
import { addDays } from "date-fns/addDays";
import { format } from "date-fns/format";
import { isValid } from "date-fns/isValid";
import { parse } from "date-fns/parse";
import { tt } from "../i18n";
import { plural } from "./plural";

/**
 * Возвращает дату в виде «ГГГГ-ММ-ДД» или null, если разобрать не удалось.
 * Пустая строка — это не ошибка, а «дату не назвали»: тоже null, проверять
 * заполненность полю, а не разбору.
 */
export function parseDueDate(text: string | null | undefined): string | null {
  const parts = String(text ?? "").match(/\d+/g);
  if (!parts || parts.length !== 3) return null;

  const [a, b, c] = parts;
  const [y, m, d] = a.length === 4 ? [a, b, c] : [c, b, a];
  if (y.length !== 4) return null;

  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const parsed = parse(iso, "yyyy-MM-dd", new Date());
  return isValid(parsed) ? format(parsed, "yyyy-MM-dd") : null;
}

/**
 * Срок доплаты из поля: дата для сервера или что с ней не так — словами.
 *
 * Правила те же, что у сервера (web api/services/order-shared,
 * assertFieldDueDate). Проверяются до отправки: без связи отказ приходит через
 * час, когда товар отдан и курьер уехал.
 *
 * @param graceDays Отсрочка магазина в днях; undefined — сервер прежней версии о ней не сказал.
 */
export function readDueDate(text: string, graceDays: number | undefined, now = new Date()): { due: string | null; problem: string | null } {
  const raw = text.trim();
  if (!raw) return { due: null, problem: null };
  const due = parseDueDate(raw);
  if (!due) return { due: null, problem: tt(`«${raw}» — напишите день, месяц и год, например ${format(addDays(now, 7), "dd.MM.yyyy")}.`, `«${raw}» — kun, oy va yilni yozing, masalan ${format(addDays(now, 7), "dd.MM.yyyy")}.`) };
  if (due < format(now, "yyyy-MM-dd")) return { due: null, problem: tt(`${raw} уже прошло — укажите будущий день.`, `${raw} o'tib ketgan — kelajakdagi kunni yozing.`) };
  if (graceDays === undefined) return { due, problem: null };
  const last = addDays(now, graceDays);
  if (due <= format(last, "yyyy-MM-dd")) return { due, problem: null };
  const until = format(last, "dd.MM.yyyy");
  return { due: null, problem: tt(`Срок — не позже ${until}: отсрочка магазина ${graceDays} ${plural(graceDays, "день", "дня", "дней")}. Дольше может назначить офис.`, `Muddat ${until} dan kechikmasin: do'konga ${graceDays} kun muhlat berilgan. Undan uzog'ini ofis belgilaydi.`) };
}

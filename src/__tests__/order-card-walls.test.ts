/**
 * Карточка заказа без дорог в стену.
 *
 * Агент видел «Удалить заказ», подтверждал — «Не удалось удалить. Попробуйте
 * ещё раз». Открывал «Изменить» у доставленного, правил 12 → 8 — «Не удалось
 * обновить количество». Сервер при этом отвечал внятно («заказ уже у
 * курьера — оформляется возвратом через офис»), а экран прятал текст.
 *
 * Сами кнопки по ролям и состояниям проверяют экраны (order-page, office-order,
 * order-edit-page); здесь — то, чего нажатием не поймать.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canEditOrder } from "../lib/order-stage";
import { ORDER_STATUSES } from "../lib/order-status";
import { isOffice } from "../lib/tabs";

const read = (p: string) => readFileSync(p, "utf8");
const DOERS = ["src/hooks/useOrderActions.ts", "src/hooks/useOrderEdit.ts", "src/components/order/OrderComments.tsx"];
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));

describe("карточка заказа", () => {
  it("состав меняют, пока заказ не ушёл к курьеру, — то же правило у сервера", () => {
    expect(Object.keys(ORDER_STATUSES).filter(canEditOrder).sort()).toEqual(["new", "pending", "processing"]);
    expect(["ceo", "operator", "supervisor", "agent", undefined].map(isOffice)).toEqual([true, true, false, false, false]);
  });

  it("отказ сервера доходит до экрана словами сервера, а не «Попробуйте ещё раз»", () => {
    for (const file of DOERS) {
      const src = read(file);
      expect(src).not.toMatch(/[Пп]опробуйте ещё раз/);
      // Каждая ошибка, показанная человеку, — через один и тот же разбор.
      expect(src.match(/notify\.error\((?!errorText\()/g)).toBeNull();
      expect(src).toContain("notify.error(errorText(e))");
    }
  });

  it("слова двуязычны и там, где храповик их не видит, — прямо в разметке", () => {
    const all = files("src/components/order");
    expect(all.length).toBeGreaterThan(12);
    for (const file of all) expect(read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).not.toMatch(/>[^<>{}\n()=;]*[А-Яа-я][^<>{}\n()=;]*</);
  });
});

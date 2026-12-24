import { existsSync, readFileSync } from "fs";
import { join } from "path";

/**
 * Наличные на руках — по расчёту заказов (касса убрана 18.09.2026: «деньги
 * живут в заказе»).
 *
 *   · ручка order.myCash позвана из api.ts; ручек cash.* нет;
 *   · экрана cash и ссылки на него нет; tare.* тоже нет (ван-селлинг
 *     вернулся 22.12.2026 — его стережёт van-screens.test.tsx);
 *   · строку «на руках» на главной агента и курьера стережёт
 *     home-by-role.test.tsx: там видно сам экран.
 */
const root = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const API = strip(read("src", "api.ts"));
const LAYOUT = read("app", "_layout.tsx");
const PROFILE = strip(read("app", "(tabs)", "profile.tsx"));

describe("наличные на руках", () => {
  it("ручка — order.myCash; кассы и тары в api.ts нет", () => {
    expect(API).toContain("export async function getMyCash(");
    expect(API).toContain('"order.myCash"');
    expect(API).not.toMatch(/"(cash|tare)\./);
  });
  it("экрана cash нет, ссылок на него нет", () => {
    expect(existsSync(join(root, "app", "cash.tsx"))).toBe(false);
    expect(LAYOUT).not.toContain('name="cash"');
    expect(PROFILE).not.toContain('router.push("/cash")');
  });
});

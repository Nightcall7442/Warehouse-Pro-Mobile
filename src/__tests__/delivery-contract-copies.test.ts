/**
 * Копии контрактов веба: причины недоставки и подпись получателя.
 *
 * ── Зачем ───────────────────────────────────────────────────────────────────
 *
 * Телефон не может импортировать contracts/ веба, а списки обязаны быть
 * одними: courier.markFailed и courier.reschedule принимают ровно эти коды
 * причин, courier.saveProof — подпись ровно в этой рамке. Разойдись копия хоть
 * на букву кода — сервер отвергнет отметку курьера, и она повиснет красной
 * строкой в очереди.
 *
 * Поэтому копия побайтная: шапка-комментарий, а ниже — файл веба как есть.
 * Веб сверяет копию скриптом (scripts/mobile-contract.mjs, COPIES) и помнит
 * тот же отпечаток своим тестом; здесь — отпечаток тела копии. Поменяли
 * контракт в вебе — копию переносят тем же заходом и обновляют отпечаток в
 * обоих репозиториях.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DELIVERY_FAIL_REASONS } from "../lib/delivery-fail-reason";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/** Тело копии — всё после шапки: ровно то, что скрипт веба сравнивает с файлом веба. */
function body(path: string): string {
  const text = read(path);
  expect(text.startsWith("/*")).toBe(true);
  const end = text.indexOf("*/\n");
  expect(end).toBeGreaterThan(0);
  return text.slice(end + 3);
}
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

describe("копии контрактов веба — побайтно", () => {
  it("причины недоставки (contracts/delivery-fail-reason.ts)", () => {
    expect(sha256(body("src/lib/delivery-fail-reason.ts"))).toBe("b2ae81ce7692c9938c2c040c7b461bd0c99eb9e3c34d31267f0b4da0b131f7ff");
  });

  it("подтверждение вручения (contracts/delivery-proof.ts)", () => {
    expect(sha256(body("src/lib/delivery-proof.ts"))).toBe("726343a6ab3614caf2bd7c1e22e2c586274fcfcc235f95cb87b0540820120b51");
  });
});

describe("api.ts говорит теми же кодами", () => {
  it("DeliveryFailCode — ровно список контракта, в том же порядке", () => {
    /*
      Тип в api.ts пишется буквально: скрипт контракта веба читает только
      api.ts и не идёт по импортам. Значит, он может отстать от копии —
      здесь и ловится.
    */
    const api = read("src/api.ts");
    const at = api.indexOf("export type DeliveryFailCode =");
    expect(at).toBeGreaterThan(-1);
    const decl = api.slice(at, api.indexOf(";", at));
    const codes = [...decl.matchAll(/"([a-z_]+)"/g)].map(m => m[1]);
    expect(codes).toEqual([...DELIVERY_FAIL_REASONS]);
  });
});

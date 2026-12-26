/**
 * В шрифтах есть все буквы, которыми здесь пишут.
 *
 * Чего в шрифте нет, телефон молча берёт из своего: слово набрано двумя разными,
 * и ни одной ошибки. Так было со всей кириллицей у DM Sans, потом с узбекскими
 * Ғ, Қ, Ҳ у Manrope: «Хонқа», «Ҳазорасп» — это районы, они стоят в каждом списке.
 *
 * Нарочная поломка: вернуть в theme.ts имена «Manrope_…» — их файлов здесь нет.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { Typography } from "../theme";

const root = join(__dirname, "..", "..");
const RUSSIAN = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя0123456789 .,-–—·«»№()%+−×/:";
const UZBEK = "ЎўҚқҒғҲҳ" + "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" + "'‘’ʻʼ";

/** Какие знаки шрифт рисует сам: таблица cmap — отрезками (формат 12) или, как встарь, четырьмя столбцами (формат 4). */
function drawn(file: string): Set<number> {
  const b = readFileSync(join(root, file)), has = new Set<number>();
  const tables = Array.from({ length: b.readUInt16BE(4) }, (_, i) => 12 + i * 16);
  const cmap = b.readUInt32BE(tables.find(o => b.toString("latin1", o, o + 4) === "cmap")! + 8);
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const at = cmap + b.readUInt32BE(cmap + 8 + i * 8);
    if (b.readUInt16BE(at) === 12) for (let g = 0; g < b.readUInt32BE(at + 12); g++) for (let c = b.readUInt32BE(at + 16 + g * 12); c <= b.readUInt32BE(at + 20 + g * 12); c++) has.add(c);
    if (b.readUInt16BE(at) === 4) {
      const size = b.readUInt16BE(at + 6);
      for (let s = 0; s < size; s += 2) {
        const start = b.readUInt16BE(at + 16 + size + s), place = at + 16 + size * 3 + s, jump = b.readUInt16BE(place);
        for (let c = start; c <= b.readUInt16BE(at + 14 + s) && c < 0xffff; c++) if (!jump || b.readUInt16BE(place + jump + (c - start) * 2)) has.add(c);
      }
    }
  }
  return has;
}
const missing = (file: string, letters: string) => { const has = drawn(file); expect(has.size).toBeGreaterThan(600); return [...letters].filter(c => !has.has(c.codePointAt(0)!)).join(""); };

const layout = readFileSync(join(root, "app", "_layout.tsx"), "utf8");
const families = [...new Set(Object.entries(Typography).flatMap(([name, value]) => (name.startsWith("font") && name !== "fontMono" ? [String(value)] : [])))];

it.each(families)("%s — свой файл, и в нём русские и узбекские буквы", family => {
  expect(layout).toContain(`import ${family} from "../assets/fonts/${family}.ttf";`);
  expect(missing(`assets/fonts/${family}.ttf`, RUSSIAN + UZBEK)).toBe("");
});

it("шрифт сумм и артикулов — русские буквы и цифры", () => {
  expect(missing("node_modules/@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf", RUSSIAN)).toBe("");
});

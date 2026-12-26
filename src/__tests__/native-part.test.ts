import { createHash } from "crypto";
import { existsSync, readFileSync, readdirSync } from "fs";
import { join, relative } from "path";

/**
 * Родная часть приложения — та, что лежит в самом APK.
 *
 * Обновление (lib/app-update) привозит код, картинки и слова. Новую камеру,
 * разрешение или значок оно не привезёт, а код под них — привезёт: приложение
 * позовёт то, чего в телефоне нет, и закроется. От этого бережёт runtimeVersion:
 * обновление получают только APK с тем же номером.
 *
 * Упало — родная часть поменялась. Поднимите runtimeVersion и version в app.json,
 * соберите новый APK и впишите сюда его отпечатки. Новый отпечаток при прежнем
 * номере — это обновление, которое закроет приложение у всех, кто его получит.
 *
 * Нарочные поломки: добавить разрешение в app.json — падает settings; поднять
 * версию expo-camera в package-lock.json — packages; тронуть plugins/ или
 * modules/ — own.
 */
const IN_APK = {
  runtimeVersion: "1.1.4",
  settings: "c079d257bf98",
  own: "f069cfc42580",
  pictures: "5562e8861ee6",
  packages: "05eaecb7ba24",
};

const root = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(root, path));
const print = (...parts: Array<string | Buffer>) => parts.reduce((hash, part) => hash.update(part).update("\0"), createHash("sha256")).digest("hex").slice(0, 12);

const { version, runtimeVersion, ...settings } = JSON.parse(read("app.json").toString()).expo as Record<string, unknown> & { version: string; runtimeVersion: string };

/** Файлы, названные в app.json: значки, заставка, шрифты. */
const files = [...new Set([...JSON.stringify(settings).matchAll(/"((?:\.\/assets|node_modules)\/[^"]+)"/g)].map(m => m[1]))].sort();

/** Своё родное: правки сборки (plugins/) и свой код на Kotlin (modules/). */
const own = ["plugins", "modules"].flatMap(dir => readdirSync(join(root, dir), { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => relative(root, join(f.parentPath, f.name)).replace(/\\/g, "/"))).filter(path => !path.includes("/build/")).sort();

/** Пакеты с родной частью: у них есть папка android или своё описание для Expo. */
function packages(): string[] {
  const { packages: all } = JSON.parse(read("package-lock.json").toString()) as { packages: Record<string, { version: string; dev?: boolean }> };
  const native = (path: string) => path === "node_modules/react-native" || ["android", "expo-module.config.json"].some(part => existsSync(join(root, path, part)));
  return Object.entries(all).filter(([path, { dev }]) => path && !dev && native(path)).map(([path, p]) => `${path.replace("node_modules/", "")}@${p.version}`).sort();
}

it("родная часть та же, что в APK с этим номером", () => {
  const list = packages();
  // Ни одного — значит, искали не там, и отпечаток ничего бы не стерёг.
  expect(list.length).toBeGreaterThan(30);
  expect(files.length).toBeGreaterThan(8);
  expect(own).toEqual(expect.arrayContaining([expect.stringMatching(/^plugins\/.*\.js$/), expect.stringMatching(/^modules\/.*\.kt$/)]));
  expect({
    runtimeVersion,
    settings: print(JSON.stringify(settings)),
    // Перевод строки в рабочей копии на Windows свой, в APK он не едет.
    own: print(...own.flatMap(path => [path, read(path).toString().replace(/\r\n/g, "\n")])),
    pictures: print(...files.map(read)),
    packages: print(...list),
  }).toEqual(IN_APK);
});

it("номер версии один на app.json и package.json и не меньше номера APK", () => {
  expect(JSON.parse(read("package.json").toString()).version).toBe(version);
  const parts = (v: string) => v.split(".").map(Number);
  const [a, b] = [parts(version), parts(runtimeVersion)];
  const differs = a.findIndex((n, i) => n !== b[i]);
  expect(differs === -1 || a[differs] > b[differs]).toBe(true);
});

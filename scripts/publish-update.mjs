#!/usr/bin/env node
/**
 * Выпустить обновление: код, картинки и слова уезжают на телефоны сами
 * (src/lib/app-update.ts). Получают его все, у кого стоит APK с тем же
 * runtimeVersion, — поэтому отправлять только с согласия владельца.
 *
 *   npm run publish:update                        собрать и проверить, никуда не отправляя
 *   npm run publish:update -- "Что изменилось"    то же и отправить
 *   … "Что изменилось" --rollout-percentage 10    отправить каждому десятому
 *
 * Лучше сначала каждому десятому: версию, упавшую при запуске, телефон вернёт сам, а
 * сломавшуюся уже на экране — нет. Всё хорошо — остальным её откроет
 * npx eas-cli update:edit --rollout-percentage 100, плохо — отзовёт
 * npx eas-cli update:revert-update-rollout.
 *
 * Перед этим поднимите version в app.json, package.json и package-lock.json:
 * по ней видно, у кого что стоит. runtimeVersion не трогайте — он меняется только
 * с новым APK, и напоминает об этом src/__tests__/native-part.test.ts.
 *
 * Чего боимся. Адрес сервера и ключ карт попадают в сборку из окружения. Забытый
 * .env с тестовым сервером увёл бы туда все телефоны разом. Поэтому своё
 * окружение сюда не пускаем, берём то, с которым Expo собирает APK, и сверяем и
 * его, и готовый файл. И отправляется только влитое в master: его прошли проверки и
 * обход на Android.
 *
 * Вышло плохо у всех — npx eas-cli update:rollback вернёт прежнее.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SERVER = "https://www.warehouse-pro.uz";
const MAP_KEY = "EXPO_PUBLIC_YANDEX_MAPS_API_KEY";
/** Окружение на Expo, из которого собирается раздаваемый APK: профиль preview в eas.json. */
const FROM = "preview";
const OUT = "dist";

const stop = why => { console.error(`\nНе выпускаем: ${why}.`); process.exit(1); };
const npm = process.env.npm_execpath;
if (!npm) stop("запускайте через npm run publish:update");
const run = (args, env) => {
  const { status } = spawnSync(process.execPath, [npm, "exec", "--yes", "--", ...args], { stdio: "inherit", env });
  if (status !== 0) stop(`не вышло «${args.slice(0, 2).join(" ")}»`);
};

/** Внутри окружения Expo: сюда нас вызывает env:exec ниже. */
function build() {
  // По готовому файлу чужой адрес не поймать: живой лежит в коде запасным всегда (src/api.ts).
  const to = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (to && to !== SERVER) stop(`в окружении ${FROM} на Expo другой адрес сервера: ${to}`);
  // --clear: в кэше сборщика лежит код с прежним адресом и прежним номером версии.
  run(["expo", "export", "--platform", "android", "--output-dir", OUT, "--clear"], process.env);
  const bundles = readdirSync(OUT, { recursive: true }).map(String).filter(file => /\.(hbc|js)$/.test(file));
  const code = Buffer.concat(bundles.map(file => readFileSync(join(OUT, file)))).toString("latin1");
  if (!code.includes(SERVER)) stop(`в собранном нет адреса ${SERVER}`);
  if (!process.env[MAP_KEY] || !code.includes(process.env[MAP_KEY])) stop(`в собранном нет ключа карт (${MAP_KEY})`);
}

const [what, ...more] = process.argv.slice(2);
if (what === "--build") { build(); process.exit(0); }
if (what?.startsWith("-")) stop("сначала скажите в кавычках, что изменилось, а ключи — после");

const git = (...args) => execFileSync("git", args).toString().trim();
const { version, runtimeVersion } = JSON.parse(readFileSync("app.json", "utf8")).expo;
if (version === runtimeVersion) stop(`версия ${version} та же, что в самом APK, — поднимите её`);
if (git("status", "--porcelain")) stop("в папке есть незаписанные правки");
git("fetch", "--quiet", "origin", "master");
if (git("rev-parse", "HEAD") !== git("rev-parse", "FETCH_HEAD")) stop("это не то, что влито в master");
// Влить можно и с красной проверкой, а код, который зовёт родное не из APK, закроет приложение у всех.
run(["jest", "src/__tests__/native-part.test.ts"], process.env);

const clean = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("EXPO_PUBLIC_"))), EXPO_NO_DOTENV: "1" };
run(["eas-cli", "env:exec", FROM, "node scripts/publish-update.mjs --build", "--non-interactive"], clean);
if (!what) {
  console.log(`\nГотово к выпуску: ${version} для APK ${runtimeVersion}. Отправить — та же команда и что изменилось, в кавычках.`);
  process.exit(0);
}
run(["eas-cli", "update", "--channel", "production", "--environment", FROM, "--platform", "android", "--skip-bundler", "--input-dir", OUT, "--message", `${version}: ${what}`, "--non-interactive", ...more], clean);

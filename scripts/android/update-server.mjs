#!/usr/bin/env node
/**
 * Сервер обновлений на один прогон: отдаёт телефону версии, собранные
 * .github/workflows/android.yml, тем же языком, что и настоящий у Expo
 * (docs.expo.dev/technical-specs/expo-updates-1).
 *
 *   node scripts/android/update-server.mjs <папка с версиями>
 *
 *   PUT /publish/<папка>/<номер>   выпустить версию
 *   GET /asked                     сколько раз спрашивали и сколько файлов забрали
 *
 * Живёт отдельным процессом: проверка (android-selfupdate.mjs) ждёт ответа
 * телефона, не отпуская свой поток, и скачивание обрывалось бы на полпути.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const PORT = 3200;
const [root] = process.argv.slice(2);
const TYPE = { bundle: "application/javascript", png: "image/png", jpg: "image/jpeg", ttf: "font/ttf" };

const files = new Map();
const asked = { questions: 0, files: 0 };
let manifest = null;

function file(dir, path, ext) {
  const body = readFileSync(join(dir, path));
  const key = createHash("md5").update(body).digest("hex");
  const contentType = TYPE[ext] ?? "application/octet-stream";
  files.set(key, { body, contentType });
  return { hash: createHash("sha256").update(body).digest("base64url"), key, contentType, fileExtension: `.${ext}`, url: `http://127.0.0.1:${PORT}/files/${key}` };
}

function publish(name, version) {
  const dir = join(root, name);
  const { bundle, assets } = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8")).fileMetadata.android;
  const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
  manifest = {
    id: randomUUID(), createdAt: new Date().toISOString(), runtimeVersion: app.runtimeVersion,
    launchAsset: file(dir, bundle, "bundle"), assets: assets.map(({ path, ext }) => file(dir, path, ext)),
    metadata: {}, extra: { expoClient: { ...app, version } },
  };
}

function answer(res, status, body, headers = {}) {
  res.writeHead(status, { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0", ...headers });
  res.end(body);
}

createServer((req, res) => {
  const [, what, ...rest] = req.url.split("/");
  if (what === "manifest") {
    asked.questions++;
    // Новой нет — пустой ответ 204, как у Expo.
    return manifest ? answer(res, 200, JSON.stringify(manifest), { "content-type": "application/expo+json" }) : answer(res, 204);
  }
  if (what === "files" && files.has(rest[0])) {
    asked.files++;
    const { body, contentType } = files.get(rest[0]);
    return answer(res, 200, body, { "content-type": contentType });
  }
  if (what === "publish" && req.method === "PUT") publish(...rest);
  else if (what !== "asked") return answer(res, 404, "{}");
  return answer(res, 200, JSON.stringify(asked), { "content-type": "application/json" });
}).listen(PORT, "127.0.0.1", () => console.log("Сервер обновлений готов"));

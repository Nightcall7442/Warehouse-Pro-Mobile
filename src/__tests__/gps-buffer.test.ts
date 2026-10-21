/**
 * Буфер точек GPS: один на все потоки, объявлен в точке входа, выливается не
 * только фоновой задачей.
 *
 * Буфер трогают четверо: фоновая задача на каждую точку от системы, ручная
 * точка с экрана, точка при отметке визита и проход синхронизации при возврате
 * связи. Два одновременных «прочитать → отправить → записать остаток» теряли
 * точки: последний писатель затирал то, что дописал первый, — дыра в маршруте,
 * которую нечем восстановить.
 *
 * Сама задача объявлялась там, где её включают, — на вкладке «GPS». Когда
 * система будит убитое приложение ради накопленных точек, она поднимает бандл
 * и ищет задачу по имени; вкладка при этом не открывается, задача «не найдена»,
 * точки выброшены.
 */
jest.mock("../api", () => ({ saveLocation: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";
import * as api from "../api";
import { readFileSync } from "node:fs";
import { bufferLocation, flushPendingLocations } from "../backgroundLocation";

const save = api.saveLocation as jest.Mock;
// Время съёмки — час назад, а не в фиксированный день: точку старше недели
// буфер выбрасывает (сервер ей не поверит), и стенд с датой в прошлом начал
// бы проверять выброс вместо отправки.
const BASE = Date.now() - 3_600_000;
const pt = (n: number) => ({ lat: 41 + n / 1000, lng: 69.24, accuracy: 10, recordedAt: new Date(BASE + n * 1000).toISOString() });
const stored = async () => (JSON.parse((await AsyncStorage.getItem("pending_locations")) ?? "[]") as { lat: number }[]).map(p => p.lat);
const tick = () => new Promise<void>(r => { setTimeout(r, 1); });

beforeEach(async () => {
  save.mockReset();
  await AsyncStorage.clear();
  // Вошедший агент: без него точке некого назвать хозяином, и буфер её не берёт.
  sessionStorage.setItem("cached_user", JSON.stringify({ id: 7 }));
});

describe("буфер точек", () => {
  it("одновременные записи не затирают друг друга", async () => {
    await Promise.all([bufferLocation(pt(1)), bufferLocation(pt(2)), bufferLocation(pt(3))]);
    expect(await stored()).toEqual([pt(1).lat, pt(2).lat, pt(3).lat]);
  });

  it("точка, снятая во время выливания, не теряется", async () => {
    await bufferLocation(pt(1), pt(2));
    // Сервер отвечает медленно; пока первая точка в пути, приходит третья.
    let release!: () => void;
    save.mockImplementationOnce(() => new Promise<void>(r => { release = r; }));
    save.mockResolvedValue(undefined);
    const flushing = flushPendingLocations();
    while (save.mock.calls.length === 0) await tick();
    const adding = bufferLocation(pt(3));
    release();
    await Promise.all([flushing, adding]);
    // Первые две ушли; третья ждёт следующего прохода, а не стёрта остатком.
    expect(save).toHaveBeenCalledTimes(2);
    expect(await stored()).toEqual([pt(3).lat]);
  });

  it("время съёмки уходит вместе с точкой", async () => {
    save.mockResolvedValue(undefined);
    await bufferLocation(pt(7));
    await flushPendingLocations();
    expect(save).toHaveBeenCalledWith(pt(7).lat, 69.24, 10, undefined, pt(7).recordedAt, undefined);
  });
});

describe("фоновая задача", () => {
  it("объявлена при загрузке модуля, а модуль подключён в точке входа", () => {
    expect(TaskManager.defineTask).toHaveBeenCalledWith("background-location-task", expect.any(Function));
    const layout = readFileSync("app/_layout.tsx", "utf8");
    expect(layout).toContain('from "../src/backgroundLocation"');
  });
});

/*
  Какие отказы выбрасывают точку, а какие держат её до следующего прохода.

  Курьер до серверной правки получал на каждую точку «у вашей роли нет прав»
  (403): он считался временным, и первая же точка вставала пробкой — буфер
  копился днями. Отказ по подписке — тоже 403, но кончается продлением, и его
  точки обязаны ждать. Точка старше недели не отправляется вовсе: сервер не
  примет её время и положит на карту «сейчас».
*/
describe("отказы сервера", () => {
  const refusal = (status: number, message: string) =>
    Object.assign(new Error(message), { response: { status, data: { error: { json: { message } } } } });

  it("отказ по роли — точка выбрасывается, проход идёт дальше", async () => {
    save.mockRejectedValueOnce(refusal(403, "Нет доступа: у вашей роли нет прав на это."));
    save.mockResolvedValue(undefined);
    await bufferLocation(pt(1), pt(2));
    await flushPendingLocations();
    expect(save).toHaveBeenCalledTimes(2);
    expect(await stored()).toEqual([]);
  });

  it("отказ по роли узнаётся и по-узбекски, и исходным английским", async () => {
    save.mockRejectedValueOnce(refusal(403, "Ruxsat yo'q: rolingizda bunga huquq yo'q."));
    save.mockRejectedValueOnce(refusal(403, "Insufficient permissions"));
    await bufferLocation(pt(1), pt(2));
    await flushPendingLocations();
    expect(await stored()).toEqual([]);
  });

  it("другой 403 (подписка) — точки ждут, проход встаёт", async () => {
    save.mockRejectedValue(refusal(403, "Подписка организации закончилась"));
    await bufferLocation(pt(1), pt(2));
    await flushPendingLocations();
    expect(save).toHaveBeenCalledTimes(1);
    expect(await stored()).toEqual([pt(1).lat, pt(2).lat]);
  });

  it("точка старше недели не отправляется и не держит остальные", async () => {
    save.mockResolvedValue(undefined);
    const old = { ...pt(1), recordedAt: new Date(Date.now() - 8 * 86_400_000).toISOString() };
    await bufferLocation(old, pt(2));
    await flushPendingLocations();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toBe(pt(2).lat);
    expect(await stored()).toEqual([]);
  });
});

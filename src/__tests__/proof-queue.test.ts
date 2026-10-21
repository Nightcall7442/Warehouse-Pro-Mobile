/**
 * Очередь подтверждений вручения (store/proof-queue).
 *
 * ── Что стережётся ──────────────────────────────────────────────────────────
 *
 *   · адрес загруженного снимка записан в запись — в памяти и на диске — ДО
 *     вызова courier.saveProof: пропал ответ, приложение убили — повтор шлёт
 *     тот же адрес, второй загрузки того же кадра нет (у ручки нет ключа
 *     повтора, она узнаёт повтор по содержанию);
 *   · принятая часть второй раз не уходит;
 *   · подтверждение ждёт, пока уйдёт «Доставлено» по этому заказу: сервер
 *     принимает его только у доставленного;
 *   · кадр камеры копируется в documentDirectory (кэш камеры система чистит);
 *   · отвергнутое сервером — с причиной, само не повторяется; «Повторить»
 *     отправляет снова; чужое не уходит и не убирается.
 *
 * Нарочные поломки: убрать patch с адресом до saveDeliveryProof — падает
 * «переживает перезапуск» (вторая загрузка); убрать waitsForDelivery из
 * прохода — падает «ждёт отметку»; писать на диск data-URL — падает
 * «data-URL на диск не пишется».
 */
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  copyAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async () => {}),
}));
jest.mock("../storage", () => ({
  SecureStore: { getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) },
}));
jest.mock("../api", () => ({
  API_BASE: "https://test.local",
  createOrder: jest.fn(),
  markOutForDelivery: jest.fn(), markDelivered: jest.fn(), markFailed: jest.fn(), completeDelivery: jest.fn(), rescheduleDelivery: jest.fn(),
  updatePlanStatus: jest.fn(), saveVisitPhoto: jest.fn(), uploadFile: jest.fn(), saveDeliveryProof: jest.fn(),
  getMe: jest.fn(), login: jest.fn(), logout: jest.fn(),
}));
jest.mock("../backgroundLocation", () => ({
  startBackgroundTracking: jest.fn(async () => ({ success: true })),
  stopBackgroundTracking: jest.fn(async () => {}),
  isBackgroundTrackingActive: jest.fn(async () => false),
  bufferLocation: jest.fn(async () => {}),
  flushPendingLocations: jest.fn(async () => {}),
}));
// Нативного модуля картинок в jsdom нет: «подготовленный» снимок — data-URL от пути.
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async (uri: string) => ({ dataUrl: `data:${uri}` })) }));

import { waitFor } from "@testing-library/react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as api from "../api";
import { useProofQueue, type ProofEntry } from "../store/proof-queue";
import { useOfflineStore } from "../store/offline";
import { useAuthStore } from "../store/auth";
import { useToastStore } from "../store/toast";

const apiMock = api as unknown as Record<string, jest.Mock>;
const fs = FileSystem as unknown as { copyAsync: jest.Mock; deleteAsync: jest.Mock };
const prepare = (require("../lib/prepare-photo") as { preparePhoto: jest.Mock }).preparePhoto;

const SIG = { w: 1000, h: 500, strokes: [[100, 100, 400, 300, 700, 120]] };
const S3 = "https://cdn.test/deliveries/7/a.jpg";
const OK = { success: true, photoCount: 1, hasSignature: true, recipientName: null };
const disk = async () => JSON.parse((await AsyncStorage.getItem("pending_delivery_proofs")) ?? "[]") as ProofEntry[];
const rejection = (message: string) => Object.assign(new Error(message), { serverRejected: true, trpcMessage: message, response: { status: 400 } });
const delivered = (synced: boolean, ownerId = 10) =>
  ({ id: `d-${ownerId}`, action: { type: "markDelivered" as const, orderId: 41 }, createdAt: new Date().toISOString(), synced, ownerId });

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useAuthStore.setState({ user: { id: 10, name: "Курьер", role: "courier" } as never });
  useOfflineStore.setState({ orders: [], deliveryActions: [], loaded: true, syncingOrders: false, syncingActions: false });
  useProofQueue.setState({ entries: [], loaded: true, syncing: false });
  useToastStore.setState({ toast: null } as never);
});

describe("снимок и повтор без дублей", () => {
  it("кадр — копия в documentDirectory; адрес загрузки переживает оборванный проход и перезапуск, второй загрузки нет", async () => {
    expect(await useProofQueue.getState().add({
      orderId: 41, orderNumber: "ЗК-41", shopName: "Магазин у дома",
      photoUris: ["file:///cache/Camera/cam-1.jpg"], signature: SIG, recipientName: "  Дилшод ",
    })).toBe(true);
    const [e] = useProofQueue.getState().entries;
    expect(e.photos[0].uri).toMatch(/^file:\/\/\/docs\/proof-.+\.jpg$/);
    expect(fs.copyAsync).toHaveBeenCalledWith({ from: "file:///cache/Camera/cam-1.jpg", to: e.photos[0].uri });
    expect(e.recipientName).toBe("Дилшод");
    expect(e.ownerId).toBe(10);

    // Снимок загрузился, ответ ручки пропал.
    apiMock.uploadFile.mockResolvedValue(S3);
    apiMock.saveDeliveryProof.mockRejectedValueOnce(new Error("Network Error"));
    await useProofQueue.getState().sync();
    expect(apiMock.uploadFile).toHaveBeenCalledWith(`data:${e.photos[0].uri}`, "deliveries");
    expect(useProofQueue.getState().entries[0]).toMatchObject({ status: "failed", retryable: true });
    expect(useProofQueue.getState().entries[0].photos[0].url).toBe(S3);
    expect((await disk())[0].photos[0].url).toBe(S3);

    // Приложение убили: память пуста, очередь читается с диска.
    useProofQueue.setState({ entries: [], loaded: false });
    await useProofQueue.getState().load();
    apiMock.saveDeliveryProof.mockResolvedValue(OK);
    await useProofQueue.getState().sync();

    expect(apiMock.uploadFile).toHaveBeenCalledTimes(1);
    expect(apiMock.saveDeliveryProof).toHaveBeenLastCalledWith({ orderId: 41, photo: S3, signature: SIG, recipientName: "Дилшод" });
    expect(useProofQueue.getState().entries).toEqual([]);
    expect(await disk()).toEqual([]);
    // Ушло — своя копия кадра больше не нужна.
    expect(fs.deleteAsync).toHaveBeenCalledWith(e.photos[0].uri, { idempotent: true });
  });

  it("принятая часть второй раз не уходит; подпись и имя — с первым снимком", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: ["file:///cache/a.jpg", "file:///cache/b.jpg"], signature: SIG });
    apiMock.uploadFile.mockResolvedValueOnce(S3).mockRejectedValueOnce(new Error("Network Error"));
    apiMock.saveDeliveryProof.mockResolvedValue(OK);
    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof.mock.calls).toEqual([[{ orderId: 41, photo: S3, signature: SIG, recipientName: undefined }]]);

    apiMock.uploadFile.mockResolvedValue("https://cdn.test/deliveries/7/b.jpg");
    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof.mock.calls).toEqual([
      [{ orderId: 41, photo: S3, signature: SIG, recipientName: undefined }],
      [{ orderId: 41, photo: "https://cdn.test/deliveries/7/b.jpg" }],
    ]);
    expect(useProofQueue.getState().entries).toEqual([]);
  });

  it("data-URL (у организации нет хранилища) на диск не пишется — только в памяти", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: ["file:///cache/a.jpg"] });
    apiMock.uploadFile.mockResolvedValue("data:image/jpeg;base64,AAAA");
    apiMock.saveDeliveryProof.mockRejectedValueOnce(new Error("Network Error"));
    await useProofQueue.getState().sync();
    expect(useProofQueue.getState().entries[0].photos[0].url).toBe("data:image/jpeg;base64,AAAA");
    expect((await disk())[0].photos[0].url).toBeUndefined();
  });

  it("кадр пропал с телефона — подтверждение уходит без него, с предупреждением", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: ["file:///cache/a.jpg"], recipientName: "Дилшод" });
    prepare.mockRejectedValueOnce(new Error("File not found"));
    apiMock.saveDeliveryProof.mockResolvedValue(OK);
    await useProofQueue.getState().sync();
    expect(apiMock.uploadFile).not.toHaveBeenCalled();
    expect(apiMock.saveDeliveryProof.mock.calls).toEqual([[{ orderId: 41, signature: undefined, recipientName: "Дилшод" }]]);
    expect(useToastStore.getState().toast?.message).toMatch(/Снимок пропал/);
  });
});

describe("порядок: сначала «Доставлено»", () => {
  it("ждёт, пока уйдёт отметка «Доставлено» по этому заказу, потом уходит", async () => {
    useOfflineStore.setState({ deliveryActions: [delivered(false)] });
    await useProofQueue.getState().add({ orderId: 41, photoUris: [], signature: SIG });
    apiMock.saveDeliveryProof.mockResolvedValue(OK);

    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof).not.toHaveBeenCalled();
    expect(useProofQueue.getState().entries[0].status).toBe("waiting");

    // Отметка ушла — подтверждение следом.
    useOfflineStore.setState({ deliveryActions: [delivered(true)] });
    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof).toHaveBeenCalledWith({ orderId: 41, signature: SIG, recipientName: undefined });
    expect(useProofQueue.getState().entries).toEqual([]);
  });

  it("очередь отметок ещё не прочитана — неизвестно, ушло ли «Доставлено»: не шлёт", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: [], signature: SIG });
    useOfflineStore.setState({ loaded: false });
    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof).not.toHaveBeenCalled();
  });

  it("чужая отметка по тому же заказу подтверждение не держит", async () => {
    useOfflineStore.setState({ deliveryActions: [delivered(false, 77)] });
    await useProofQueue.getState().add({ orderId: 41, photoUris: [], recipientName: "Дилшод" });
    apiMock.saveDeliveryProof.mockResolvedValue(OK);
    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof).toHaveBeenCalledTimes(1);
  });
});

describe("отказы и хозяин", () => {
  it("отвергнутое — с причиной и само не повторяется; «Повторить» отправляет снова", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: [], signature: SIG });
    apiMock.saveDeliveryProof.mockRejectedValueOnce(rejection("Подтверждение принимается неделю после доставки"));
    await useProofQueue.getState().sync();
    const [e] = useProofQueue.getState().entries;
    expect(e).toMatchObject({ status: "failed", retryable: false, error: "Подтверждение принимается неделю после доставки" });
    expect((await disk())[0].retryable).toBe(false);

    await useProofQueue.getState().sync();
    expect(apiMock.saveDeliveryProof).toHaveBeenCalledTimes(1);

    apiMock.saveDeliveryProof.mockResolvedValue(OK);
    await useProofQueue.getState().retry(e.id);
    await waitFor(() => expect(useProofQueue.getState().entries).toEqual([]));
    expect(apiMock.saveDeliveryProof).toHaveBeenCalledTimes(2);
  });

  it("без вошедшего в очередь не ложится; чужое не уходит, не убирается и не повторяется", async () => {
    useAuthStore.setState({ user: null } as never);
    expect(await useProofQueue.getState().add({ orderId: 41, photoUris: [], signature: SIG })).toBe(false);
    expect(useProofQueue.getState().entries).toEqual([]);

    useAuthStore.setState({ user: { id: 10, name: "Курьер", role: "courier" } as never });
    const foreign: ProofEntry = { id: "x", orderId: 41, photos: [], signature: SIG, createdAt: new Date().toISOString(), ownerId: 77, synced: false, status: "failed", retryable: false, error: "Отклонено" };
    useProofQueue.setState({ entries: [foreign] });
    await useProofQueue.getState().sync();
    await useProofQueue.getState().remove("x");
    await useProofQueue.getState().retry("x");
    await new Promise(r => setTimeout(r, 0));
    expect(useProofQueue.getState().entries).toEqual([foreign]);
    expect(apiMock.saveDeliveryProof).not.toHaveBeenCalled();
  });

  it("убрать своё — запись уходит с диска, своя копия кадра удаляется, чужой файл — нет", async () => {
    await useProofQueue.getState().add({ orderId: 41, photoUris: ["file:///cache/a.jpg"] });
    const [e] = useProofQueue.getState().entries;
    useProofQueue.setState({ entries: [{ ...e, photos: [...e.photos, { uri: "file:///cache/not-ours.jpg" }] }] });
    await useProofQueue.getState().remove(e.id);
    expect(useProofQueue.getState().entries).toEqual([]);
    expect(await disk()).toEqual([]);
    expect(fs.deleteAsync.mock.calls.map(c => c[0])).toEqual([e.photos[0].uri]);
  });
});

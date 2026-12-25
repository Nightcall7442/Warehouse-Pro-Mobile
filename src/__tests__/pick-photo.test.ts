/**
 * Камера и галерея (lib/pick-photo).
 *
 * На Android 7–9 камера просит ещё и доступ к памяти: без него снимок некуда
 * записать. Отказал один раз — и приложение вечно отвечало «Камера не
 * открылась. Попробуйте ещё раз», хотя пробовать было бесполезно: включить
 * доступ можно только в настройках.
 */
jest.mock("../lib/outside", () => ({ openAppSettings: jest.fn() }));

import { Alert, Platform, type AlertButton } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Picker from "expo-image-picker";
import { openAppSettings } from "../lib/outside";
import { askPhoto, takePhoto } from "../lib/pick-photo";
import { useToastStore } from "../store/toast";

const camera = Picker.launchCameraAsync as jest.Mock, gallery = Picker.launchImageLibraryAsync as jest.Mock;
const os = Platform.OS;
const toast = () => useToastStore.getState().toast?.message ?? "";
const settle = () => new Promise(r => setTimeout(r, 0));
const kept = () => AsyncStorage.getItem("visit_shot");
let alert: jest.SpyInstance;
const press = (text: string) => (alert.mock.calls.at(-1)![2] as AlertButton[]).find(b => b.text === text)!.onPress!();

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (Platform as { OS: string }).OS = "android";
  useToastStore.setState({ toast: null } as never);
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  (Picker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
});
afterEach(() => { (Platform as { OS: string }).OS = os; alert.mockRestore(); });

it("доступ к памяти не дан — сказано, чего не хватает, и ведёт в настройки", async () => {
  camera.mockRejectedValueOnce(Object.assign(new Error("User rejected permissions"), { code: "ERR_USER_REJECTED_PERMISSIONS" }));
  expect(await takePhoto()).toBeNull();
  expect(alert.mock.calls[0][1]).toMatch(/доступ к файлам и фото/);
  expect(toast()).toBe("");
  press("Настройки");
  expect(openAppSettings).toHaveBeenCalledTimes(1);
});

it("не открылась по другой причине — просим попробовать ещё раз", async () => {
  camera.mockRejectedValueOnce(new Error("Missing activity"));
  expect(await takePhoto()).toBeNull();
  expect(toast()).toMatch(/Попробуйте ещё раз/);
  expect(alert).not.toHaveBeenCalled();
});

it.each([["Сделать фото", camera], ["Выбрать из галереи", gallery]])("«%s»: пока снимают, записано, куда вернуть снимок; вернулся — запись не нужна", async (label, picker) => {
  let shoot: (result: object) => void = () => {};
  picker.mockReturnValueOnce(new Promise(resolve => { shoot = resolve; }));
  const got = jest.fn();
  askPhoto("Фото магазина", got, { ownerId: 7, shop: true });
  press(label);
  await settle();
  expect(JSON.parse((await kept())!)).toMatchObject({ ownerId: 7, shop: true });
  shoot({ canceled: false, assets: [{ uri: "file:///cam/1.jpg" }] });
  await settle();
  expect(got).toHaveBeenCalledWith("file:///cam/1.jpg");
  expect(await kept()).toBeNull();
});

it("передумал снимать — запись убрана: следующий запуск не откроет анкету сам", async () => {
  camera.mockResolvedValueOnce({ canceled: true });
  const got = jest.fn();
  askPhoto("Фото магазина", got, { ownerId: 7, shop: true });
  press("Сделать фото");
  await settle();
  expect(got).not.toHaveBeenCalled();
  expect(await kept()).toBeNull();
});

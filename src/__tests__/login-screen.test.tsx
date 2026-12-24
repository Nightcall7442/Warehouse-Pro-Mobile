/**
 * Экран входа: два вопроса сервера подряд, отпечаток и конец входа.
 *
 * Человек, заведённый в двух организациях и включивший второй фактор, выбирал
 * организацию, вводил код — и приложение забывало выбор: сервер спрашивал
 * организацию снова. А «войти с отпечатком» предлагали и после выхода, когда
 * входить нечем: система требовала палец, и следом — «Сессия истекла».
 *
 * Нарочные поломки: не запоминать организацию — падает «код и организация»;
 * предлагать отпечаток без ключа — «после выхода».
 */
const mockKeys: Record<string, string> = {};
jest.mock("../storage", () => ({
  SecureStore: {
    getItemAsync: jest.fn(async (k: string) => mockKeys[k] ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => { mockKeys[k] = v; }),
    deleteItemAsync: jest.fn(async (k: string) => { delete mockKeys[k]; }),
  },
}));
jest.mock("../api", () => ({ ...jest.requireActual("../api"), login: jest.fn(), getMe: jest.fn(), logout: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "1.0" } } }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(), selectionAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import * as LocalAuthentication from "expo-local-authentication";
import Login from "../../app/(auth)/login";
import { getMe, login, TenantChoiceRequired, TotpCodeRequired } from "../api";
import { useAuthStore } from "../store/auth";
import { settle, showScreen } from "../__mocks__/screen-doubles";

const send = login as jest.Mock;
const me = getMe as jest.Mock;
const ALI = { id: 7, name: "Али", email: "ali@firma.uz", role: "agent" };
const finger = LocalAuthentication.authenticateAsync as jest.Mock;
const field = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
const type = (placeholder: string, value: string) => fireEvent.change(field(placeholder), { target: { value } });
const press = async (text: string) => { await act(async () => { fireEvent.click(screen.getByText(text)); }); };
const open = async () => { showScreen(<Login />); await settle(20); };

beforeEach(() => {
  for (const k of Object.keys(mockKeys)) delete mockKeys[k];
  jest.clearAllMocks();
  (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(true);
  (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(true);
  finger.mockResolvedValue({ success: true });
  useAuthStore.setState({ user: null, isLoading: false, isAuthenticated: false, ended: null });
});

describe("организация и код", () => {
  const choice = () => new TenantChoiceRequired("Выберите организацию", [{ tenantId: 3, name: "Восток" }, { tenantId: 4, name: "Запад" }]);
  const fill = async () => { await open(); type("you@company.com", " Ali@Firma.uz "); type("••••••••", "secret"); };

  it("код и организация уходят вместе, второй раз её не спрашивают", async () => {
    await fill();
    send.mockRejectedValueOnce(choice());
    await press("Войти");
    send.mockRejectedValueOnce(new TotpCodeRequired("Введите код"));
    await press("Запад");
    expect(screen.queryByText("Восток")).toBeNull();
    fireEvent.change(screen.getByTestId("login-totp"), { target: { value: "123456" } });
    send.mockResolvedValueOnce({ user: ALI });
    await press("Войти");
    expect(send.mock.calls.map(c => c.slice(2))).toEqual([[undefined, undefined], [4, undefined], [4, "123456"]]);
    expect(send.mock.calls[2].slice(0, 2)).toEqual(["ali@firma.uz", "secret"]);
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
  });

  it("поправил почту — прежний выбор забыт", async () => {
    await fill();
    send.mockRejectedValueOnce(new TotpCodeRequired("Введите код"));
    send.mockRejectedValueOnce(choice());
    await press("Войти");
    await press("Войти");
    send.mockRejectedValueOnce(new TotpCodeRequired("Введите код"));
    await press("Запад");
    type("you@company.com", "bek@firma.uz");
    send.mockRejectedValueOnce(new Error("Network Error"));
    await press("Войти");
    expect(send.mock.calls.at(-1)?.[2]).toBeUndefined();
    expect(screen.getByText(/Нет связи с сервером/)).toBeTruthy();
  });
});

describe("отпечаток", () => {
  beforeEach(() => { mockKeys.biometric_enabled = "true"; });

  it("после выхода не предлагается: входить нечем", async () => {
    await open();
    expect(finger).not.toHaveBeenCalled();
    expect(screen.queryByText("Войти с отпечатком")).toBeNull();
  });

  it("прежний вход цел, а связи нет — впускает", async () => {
    Object.assign(mockKeys, { session_token: "k", cached_user: JSON.stringify(ALI) });
    me.mockRejectedValue(new Error("Network Error"));
    await open();
    await waitFor(() => expect(useAuthStore.getState().user?.name).toBe("Али"));
    expect(finger).toHaveBeenCalledTimes(1);
  });

  it("чей вход, неизвестно, и связи нет — так и говорит, а не «сессия истекла»", async () => {
    mockKeys.session_token = "k";
    me.mockRejectedValue(new Error("Network Error"));
    await open();
    expect(await screen.findByText(/Нет связи с сервером/)).toBeTruthy();
    expect(screen.getByText("Войти с отпечатком")).toBeTruthy();
  });
});

it("вход закончил сервер — почта на месте и сказано, что работа цела", async () => {
  useAuthStore.setState({ ended: { email: "ali@firma.uz" } });
  await open();
  expect(field("you@company.com").value).toBe("ali@firma.uz");
  expect(screen.getByTestId("login-ended").textContent).toContain("сохранено и уйдёт само");
  type("••••••••", "secret");
  send.mockResolvedValueOnce({ user: ALI });
  await press("Войти");
  await waitFor(() => expect(useAuthStore.getState().ended).toBeNull());
});

it("вышел сам — лишнего не говорит", async () => {
  await open();
  expect(screen.queryByTestId("login-ended")).toBeNull();
  expect(field("you@company.com").value).toBe("");
});

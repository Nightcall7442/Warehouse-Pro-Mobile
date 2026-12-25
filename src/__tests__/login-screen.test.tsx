/**
 * Экран входа: два вопроса сервера подряд, отпечаток и конец входа.
 *
 * Человек, заведённый в двух организациях и включивший второй фактор, выбирал
 * организацию, вводил код — и приложение забывало выбор: сервер спрашивал
 * организацию снова. А «войти с отпечатком» предлагали и после выхода, когда
 * входить нечем: система требовала палец, и следом — «Сессия истекла».
 *
 * Каждый вопрос — своя страница: код и список организаций больше не стоят
 * между паролем и кнопкой, и вернуться назад можно стрелкой.
 *
 * Нарочные поломки: не запоминать организацию — падает «код и организация»;
 * предлагать отпечаток без ключа — «после выхода»; слать пустые поля на
 * сервер — «пустое поле»; не забывать код при возврате — «назад».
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
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
jest.mock("react-native-svg", () => ({ __esModule: true, default: () => null }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "1.0" } } }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(), selectionAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import * as LocalAuthentication from "expo-local-authentication";
import Login from "../../app/(auth)/login";
import { getMe, login, TenantChoiceRequired, TotpCodeRequired } from "../api";
import { useLangStore } from "../i18n";
import { useAuthStore } from "../store/auth";
import { settle, showScreen } from "../__mocks__/screen-doubles";
import { keyboardAway, tapField, typingIn, watchKeyboard } from "../__mocks__/typing-double";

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

  const toCode = async () => {
    await fill();
    send.mockRejectedValueOnce(choice());
    await press("Войти");
    send.mockRejectedValueOnce(new TotpCodeRequired("Введите код"));
    await press("Запад");
  };
  const back = () => act(async () => { fireEvent.click(screen.getByLabelText("Назад")); });

  it("назад с кода — к организациям, с них — к полям; набранное на месте, а код и выбор забыты", async () => {
    await toCode();
    fireEvent.change(screen.getByTestId("login-totp"), { target: { value: "111111" } });
    await back();
    expect(screen.getByText("Куда входим?")).toBeTruthy();
    send.mockRejectedValueOnce(new TotpCodeRequired("Введите код"));
    await press("Восток");
    expect(send.mock.calls.at(-1)?.slice(2)).toEqual([3, undefined]);
    expect((screen.getByTestId("login-totp") as HTMLInputElement).value).toBe("");
    await back();
    await back();
    expect([field("you@company.com").value, field("••••••••").value]).toEqual(["Ali@Firma.uz", "secret"]);
    expect(screen.queryByLabelText("Назад")).toBeNull();
  });

  it("поправил почту — прежний выбор забыт", async () => {
    await toCode();
    await back();
    await back();
    type("you@company.com", "bek@firma.uz");
    send.mockRejectedValueOnce(new Error("Network Error"));
    await press("Войти");
    expect(send.mock.calls.at(-1)).toEqual(["bek@firma.uz", "secret", undefined, undefined]);
    expect(screen.getByText(/Нет связи с сервером/)).toBeTruthy();
  });

  it("код — только цифры; неверный назван под полем, и правка его убирает", async () => {
    await toCode();
    fireEvent.change(screen.getByTestId("login-totp"), { target: { value: "12 34-56" } });
    send.mockRejectedValueOnce({ response: { status: 401, data: { error: "Неверный код подтверждения" } } });
    await press("Войти");
    expect(send.mock.calls.at(-1)?.slice(2)).toEqual([4, "123456"]);
    expect(screen.getByText("Неверный код подтверждения")).toBeTruthy();
    fireEvent.change(screen.getByTestId("login-totp"), { target: { value: "12345" } });
    expect(screen.queryByText("Неверный код подтверждения")).toBeNull();
  });

  it("код не набран — об этом говорит поле, а не ещё один запрос", async () => {
    await toCode();
    send.mockClear();
    await press("Войти");
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText("Введите код")).toBeTruthy();
  });
});

describe("поля", () => {
  it("пустое поле названо под ним самим, на сервер ничего не уходит", async () => {
    await open();
    await press("Войти");
    expect(screen.getByText("Введите email")).toBeTruthy();
    expect(screen.getByText("Введите пароль")).toBeTruthy();
    type("you@company.com", "ali@firma.uz");
    expect(screen.queryByText("Введите email")).toBeNull();
    await press("Войти");
    expect(send).not.toHaveBeenCalled();
  });

  it("отказ сервера стоит над кнопкой, пока поля не поправили", async () => {
    await open();
    type("you@company.com", "ali@firma.uz");
    type("••••••••", "nope");
    send.mockRejectedValueOnce({ response: { status: 401, data: { error: "Неверный email или пароль" } } });
    await press("Войти");
    const said = screen.getByRole("alert");
    expect(said.textContent).toContain("Неверный email или пароль");
    expect(said.compareDocumentPosition(screen.getByTestId("login-submit")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    type("••••••••", "secret");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("пароль можно показать и спрятать", async () => {
    await open();
    expect(field("••••••••").type).toBe("password");
    fireEvent.click(screen.getByLabelText("Показать пароль"));
    expect(field("••••••••").type).toBe("text");
    fireEvent.click(screen.getByLabelText("Скрыть пароль"));
    expect(field("••••••••").type).toBe("password");
  });

  it("язык меняется прямо здесь, до входа", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("O'zbekcha"));
    expect(useLangStore.getState().lang).toBe("uz");
    expect(screen.getByText("Xush kelibsiz")).toBeTruthy();
    expect(screen.getByText("Kirish")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Русский"));
    expect(screen.getByText("Добро пожаловать")).toBeTruthy();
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

describe("клавиатура", () => {
  const hung = watchKeyboard();

  it("отказ — пароль правят дальше; спросили, куда входим, — её уже нет: полей там нет", async () => {
    await open();
    type("you@company.com", "ali@firma.uz");
    type("••••••••", "secret");
    const password = field("••••••••");
    tapField(password);
    send.mockRejectedValueOnce(new Error("Неверный email или пароль"));
    await press("Войти");
    expect(typingIn()).toBe(password);
    send.mockRejectedValueOnce(new TenantChoiceRequired("Выберите организацию", [{ tenantId: 3, name: "Восток" }, { tenantId: 4, name: "Запад" }]));
    await press("Войти");
    await keyboardAway();
    expect(screen.getByText("Куда входим?")).toBeTruthy();
    expect(hung).toEqual([]);
  });
});

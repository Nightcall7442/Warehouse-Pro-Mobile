/**
 * Профиль: что видит каждая роль, что перечитывается и что говорят окна.
 *
 * Нарочные поломки: спрашивать норму у всех — падает «курьеру лишнего»; не
 * перечитывать человека — «потянул»; слать несовпавшие пароли — «пароль»;
 * выходить без вопроса — «выход».
 */
const mockRouter = { back: jest.fn(), push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "1.4.2" } } }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(), selectionAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock("../lib/prepare-photo", () => ({ preparePhoto: jest.fn(async () => ({ dataUrl: "data:image/jpeg;base64,AA" })) }));
jest.mock("../lib/session", () => ({ ...jest.requireActual("../lib/session"), sessionKey: async () => "k", renewSession: async () => {} }));
jest.mock("../api", () => ({
  ...jest.requireActual("../api"), getMe: jest.fn(), getMyQuota: jest.fn(), getTenantBranding: jest.fn(), getTenantMoneySettings: jest.fn(), getAgentSummary: jest.fn(), getShops: jest.fn(),
  updateProfile: jest.fn(), uploadFile: jest.fn(), changePassword: jest.fn(), logout: jest.fn(),
}));
let mockPull: () => Promise<unknown>;
jest.mock("../hooks/usePullRefresh", () => ({ usePullRefresh: (run: () => Promise<unknown>) => { mockPull = run; return { control: undefined }; } }));

import React from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { act, fireEvent, screen } from "@testing-library/react";
import Profile from "../../app/(tabs)/profile";
import { useLangStore } from "../i18n";
import { useAuthStore } from "../store/auth";
import { useBrandingStore } from "../store/branding";
import { useThemeStore } from "../store/theme";
import { useToastStore } from "../store/toast";
import { answer, settle, showScreen, signIn } from "../__mocks__/screen-doubles";

const api = require("../api") as Record<string, jest.Mock>;
const quota = { revenue: { actual: 1, target: 2 }, orders: { actual: 1, target: 2 }, visits: { actual: 50, target: 90 }, workDays: null };
const show = async (role: string) => { signIn(role, { email: `${role}@firma.uz` }); showScreen(<Profile />); await settle(); };
const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const press = async (id: string) => { await act(async () => { fireEvent.click(screen.getByTestId(id)); }); await settle(); };
const toast = () => useToastStore.getState().toast?.message;

beforeEach(() => {
  jest.clearAllMocks();
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  useBrandingStore.setState({ loaded: false });
  for (const name of ["updateProfile", "changePassword"]) api[name].mockReset().mockResolvedValue(undefined);
  api.getMyQuota.mockResolvedValue(quota);
  api.getTenantBranding.mockResolvedValue({ appName: "Хорезм Дистрибуция", logoUrl: null });
  api.getTenantMoneySettings.mockResolvedValue(null);
});

it.each([
  ["agent", { salary: true, debts: true, norm: true, back: false }],
  ["courier", { salary: true, debts: false, norm: false, back: false }],
  ["merchandiser", { salary: true, debts: false, norm: true, back: false }],
  ["operator", { salary: true, debts: false, norm: false, back: false }],
  ["supervisor", { salary: true, debts: false, norm: false, back: true }],
  ["ceo", { salary: false, debts: false, norm: false, back: true }],
])("%s видит своё, а курьеру лишнего у сервера не спрашивают", async (role, want) => {
  await show(role);
  expect({
    salary: !!screen.queryByTestId("profile-salary"), debts: !!screen.queryByTestId("profile-debts"),
    norm: api.getMyQuota.mock.calls.length > 0, back: !!screen.queryByLabelText("Назад"),
  }).toEqual(want);
  for (const id of ["profile-person", "profile-phone", "profile-account", "profile-sign-out"]) expect(screen.getByTestId(id)).toBeTruthy();
  expect(screen.getByText("Версия приложения 1.4.2")).toBeTruthy();
});

it("потянул — перечитано то, что на экране: человек, организация и норма, а не сводка и магазины", async () => {
  await show("agent");
  api.getMe.mockResolvedValue({ id: 1, name: "Новое Имя", role: "agent", email: "agent@firma.uz" });
  await act(async () => { await mockPull(); });
  await settle();
  expect(screen.getByTestId("profile-person").textContent).toContain("Новое Имя");
  expect(screen.getByTestId("profile-org").textContent).toBe("Хорезм Дистрибуция");
  expect(api.getMyQuota).toHaveBeenCalledTimes(2);
  expect(api.getAgentSummary).not.toHaveBeenCalled();
  expect(api.getShops).not.toHaveBeenCalled();
});

it("тему возвращают телефону, язык — рядом", async () => {
  await show("courier");
  await press("theme-dark");
  expect(useThemeStore.getState().isDark).toBe(true);
  await press("theme-system");
  expect(useThemeStore.getState().userChoice).toBe("system");
  await act(async () => { fireEvent.click(screen.getByText("O'zbekcha")); });
  expect(screen.getByText("Profil")).toBeTruthy();
});

it("имя: пустое и прежнее не сохраняются, отказ стоит под полем, набранное цело", async () => {
  await show("agent");
  await press("profile-name");
  const save = () => screen.getByTestId("name-save");
  expect(save().getAttribute("aria-disabled")).toBe("true");
  type("name-field", " А ");
  expect(save().getAttribute("aria-disabled")).toBe("true");
  type("name-field", " Али Валиев ");
  api.updateProfile.mockRejectedValueOnce(new Error("Network Error"));
  await press("name-save");
  expect(screen.getByText(/Нет связи с сервером/)).toBeTruthy();
  expect((screen.getByTestId("name-field") as HTMLInputElement).value).toBe(" Али Валиев ");
  await press("name-save");
  expect(api.updateProfile.mock.calls.at(-1)).toEqual([{ name: "Али Валиев" }]);
  expect(useAuthStore.getState().user?.name).toBe("Али Валиев");
  expect(toast()).toBe("Имя сохранено");
});

it("пароль: что не так, сказано под своим полем, и до сервера не доходит", async () => {
  await show("agent");
  await press("profile-password");
  type("password-now", "old-secret");
  type("password-next", "short");
  type("password-again", "other");
  expect(screen.queryByText(/Коротко/)).toBeNull();
  await press("password-save");
  expect(screen.getByText("Коротко: нужно не меньше 8 символов")).toBeTruthy();
  type("password-next", "long-enough");
  await press("password-save");
  expect(screen.getByText("Пароли не совпадают")).toBeTruthy();
  expect(api.changePassword).not.toHaveBeenCalled();
  type("password-again", "long-enough");
  api.changePassword.mockRejectedValueOnce({ response: { status: 401 }, config: { url: "/api/trpc/user.changePassword" } });
  await press("password-save");
  expect(screen.getByText("Текущий пароль не подошёл.")).toBeTruthy();
  type("password-now", "right-secret");
  expect(screen.queryByText("Текущий пароль не подошёл.")).toBeNull();
  await press("password-save");
  expect(api.changePassword.mock.calls.at(-1)).toEqual([{ currentPassword: "right-secret", newPassword: "long-enough" }]);
  expect(toast()).toBe("Пароль изменён");
  // Открыл снова — прежнее в полях не лежит.
  await press("profile-password");
  expect((screen.getByTestId("password-now") as HTMLInputElement).value).toBe("");
});

it("фото уходит на сервер, а в профиле — его адрес, не путь в телефоне", async () => {
  (ImagePicker as unknown as Record<string, jest.Mock>).launchImageLibraryAsync = jest.fn(async () => ({ canceled: false, assets: [{ uri: "file:///x.jpg" }] }));
  api.uploadFile.mockResolvedValue("https://s3/avatars/1.jpg");
  await show("agent");
  await press("profile-face");
  expect(api.uploadFile).toHaveBeenCalledWith("data:image/jpeg;base64,AA", "avatars");
  expect(api.updateProfile).toHaveBeenCalledWith({ avatar: "https://s3/avatars/1.jpg" });
  expect(useAuthStore.getState().user?.avatar).toBe("https://s3/avatars/1.jpg");
});

it("выход — после вопроса; двери ведут, куда названы", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const logout = jest.fn(async () => {});
  useAuthStore.setState({ logout });
  await show("agent");
  await press("profile-salary");
  await press("profile-debts");
  expect(mockRouter.push.mock.calls).toEqual([["/salary"], ["/debts"]]);
  await press("profile-sign-out");
  answer(alert, false);
  expect(logout).not.toHaveBeenCalled();
  await press("profile-sign-out");
  answer(alert, true);
  expect(logout).toHaveBeenCalledTimes(1);
});

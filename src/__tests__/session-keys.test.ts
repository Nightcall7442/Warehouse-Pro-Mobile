/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Ключ входа: гаснет вместе с выходом, переживает смену пароля.
 *
 * «Выйти» стирало ключ только в телефоне — на сервере он жил ещё месяц. А
 * смена пароля, наоборот, гасила ключ, нового приложение не брало, и человека
 * выбрасывало на экран входа сразу после «Пароль изменён».
 *
 * Нарочные поломки: не сохранять ключ из ответа — падает «смена пароля»;
 * считать любой 401 концом входа — «ответ на старый ключ».
 */
const mockNet = { calls: [] as { url: string; auth?: string }[], reply: {} as Record<string, any> };
jest.mock("axios", () => {
  const h: any = {};
  const call = async (url: string) => {
    const cfg = await h.req({ url, headers: {} });
    mockNet.calls.push({ url, auth: cfg.headers.Authorization });
    const r = await mockNet.reply[url]?.();
    if (r === 401) return h.err(Object.assign(new Error("401"), { config: cfg, response: { status: 401, data: {} } }));
    return { status: 200, data: { result: { data: { json: r ?? { success: true } } } } };
  };
  const stub = {
    create: () => ({
      interceptors: { request: { use: (f: any) => { h.req = f; } }, response: { use: (_: unknown, f: any) => { h.err = f; } } },
      get: call, post: call,
    }),
    // Прямые запросы, мимо перехватчиков: выход.
    post: async (url: string, _body: unknown, o: any) => { mockNet.calls.push({ url, auth: o?.headers?.Authorization }); const r = await mockNet.reply[url]?.(); if (r === "lost") throw new Error("Network Error"); return { status: 200, data: {} }; },
    isAxiosError: () => true,
  };
  return { __esModule: true, default: stub, ...stub };
});
const mockKeys: Record<string, string> = {};
jest.mock("../storage", () => ({
  SecureStore: {
    getItemAsync: async (k: string) => mockKeys[k] ?? null,
    setItemAsync: async (k: string, v: string) => { mockKeys[k] = v; },
    deleteItemAsync: async (k: string) => { delete mockKeys[k]; },
  },
}));

import { API_BASE, changePassword, getAgentLocations, logout } from "../api";
import { useAuthStore } from "../store/auth";

beforeEach(() => {
  mockNet.calls = []; mockNet.reply = {};
  mockKeys.session_token = "old";
  useAuthStore.setState({ user: { id: 7, role: "agent", email: "ali@firma.uz" } as any, isAuthenticated: true, ended: null });
});

it("выход гасит ключ и на сервере — тот самый, с которым вошли", async () => {
  await logout();
  expect(mockNet.calls).toEqual([{ url: `${API_BASE}/api/logout`, auth: "Bearer old" }]);
  expect(mockKeys.session_token).toBeUndefined();
});

it("выйти можно и без связи", async () => {
  mockNet.reply[`${API_BASE}/api/logout`] = () => "lost";
  await expect(logout()).resolves.toBeUndefined();
  expect(mockKeys.session_token).toBeUndefined();
});

it("смена пароля: приложение берёт новый ключ, а не остаётся с погашенным", async () => {
  mockNet.reply["/user.changePassword"] = () => ({ success: true, token: "new" });
  await changePassword({ currentPassword: "a", newPassword: "b" });
  await getAgentLocations();
  expect(mockNet.calls.at(-1)).toEqual({ url: "/agent.getLocations", auth: "Bearer new" });
});

it("сервер прежней версии ключа не даёт — старый остаётся на месте", async () => {
  await changePassword({ currentPassword: "a", newPassword: "b" });
  expect(mockKeys.session_token).toBe("old");
});

it("ответ на старый ключ пришёл после смены — из приложения не выбрасывает", async () => {
  mockNet.reply["/agent.getLocations"] = () => { mockKeys.session_token = "new"; return 401; };
  await expect(getAgentLocations()).rejects.toThrow();
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
  expect(mockKeys.session_token).toBe("new");
});

it("а отказ нынешнему ключу — это конец входа", async () => {
  mockNet.reply["/agent.getLocations"] = () => 401;
  await expect(getAgentLocations()).rejects.toThrow();
  expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, ended: { email: "ali@firma.uz" } });
  expect(mockKeys.session_token).toBeUndefined();
});

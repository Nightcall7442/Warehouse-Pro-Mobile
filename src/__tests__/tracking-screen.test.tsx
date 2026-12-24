/**
 * «Слежение»: все люди, а не только те, чей телефон прислал точку.
 *
 * Нажали на метку — человек находится и в списке; карта раскрывается во весь
 * экран и при этом не грузится заново.
 *
 * Нарочные поломки: строить список по одним точкам — падает «молчащий тоже в
 * списке»; прятать карту при сорвавшемся обновлении — «связь пропала»; брать
 * время приёма вместо времени съёмки — «утренняя точка»; считать время один
 * раз при ответе — «время идёт само».
 */
const mockMap: { props: { markers: { id: number; label: string; note?: string; online?: boolean }[]; focusId?: number; onMarkerPress: (id: number) => void } | null; mounted: number } = { props: null, mounted: 0 };
const mockCenter = jest.fn();
const mockFit = jest.fn();
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(cb, [cb]); },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/YandexMapView", () => ({
  __esModule: true,
  default: function MapDouble(p: never) {
    const R = require("react");
    mockMap.props = p;
    R.useEffect(() => { mockMap.mounted += 1; }, []);
    return R.createElement("div", { "data-testid": "map" });
  },
  centerOnAgent: (...a: unknown[]) => mockCenter(...a), fitAllMarkers: () => mockFit(),
}));
jest.mock("../api", () => ({ getAgentLocations: jest.fn(), getVisitors: jest.fn() }));

import React from "react";
import { BackHandler, Platform } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TrackingScreen from "../../app/(tabs)/tracking";
import { signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { peopleOnMap } from "../lib/people-on-map";

const api = require("../api") as Record<"getAgentLocations" | "getVisitors", jest.Mock>;
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const point = (agentId: number, agentName: string | undefined, min: number, over = {}) => ({ id: Math.random(), agentId, agentName, lat: `41.${agentId}`, lng: "69.2", accuracy: "14", batteryLevel: 40, createdAt: ago(min), at: ago(min), ...over });
let client: QueryClient;
const open = () => render(<QueryClientProvider client={client}><TrackingScreen /></QueryClientProvider>);
/** Сколько всего, на связи и молчат — числа на переключателе. */
const counts = () => [...screen.getByTestId("tracking-who").textContent!.matchAll(/· (\d+)/g)].map(m => Number(m[1]));
const rows = () => [...document.querySelectorAll('[data-testid^="person-"]')].map(el => el.getAttribute("data-testid"));
const row = (id: number) => screen.getByTestId(`person-${id}`);
const refresh = () => act(async () => { await client.refetchQueries({ queryKey: ["agentLocations"] }); });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity } } });
  useLangStore.setState({ lang: "ru" });
  signIn("supervisor");
  mockParams = {};
  mockMap.mounted = 0;
  [mockCenter, mockFit, mockPush].forEach(fn => fn.mockClear());
  api.getVisitors.mockReset().mockResolvedValue([{ id: 5, name: "Рустам" }, { id: 6, name: "Дилфуза" }, { id: 7, name: "Молчун" }]);
  api.getAgentLocations.mockReset().mockResolvedValue([point(5, "Рустам", 3), point(6, "Дилфуза", 90), point(9, "Мерч", 1)]);
});
afterEach(() => { client.clear(); });

describe("кто в списке", () => {
  it("молчащий тоже в списке и в счёте, мерчендайзер — из точек", async () => {
    open();
    expect(await screen.findByText("Молчун")).toBeTruthy();
    expect(counts()).toEqual([4, 2, 2]);
    expect(screen.getByText("за сутки ни одной точки")).toBeTruthy();
    // На карту — только тех, у кого есть место.
    expect(mockMap.props?.markers.map(m => m.id).sort()).toEqual([5, 6, 9]);
  });

  it("пока точки не приехали, ни про кого не сказано «ни одной точки»", async () => {
    api.getAgentLocations.mockReturnValue(new Promise(() => {}));
    open();
    await waitFor(() => expect(api.getVisitors).toHaveBeenCalled());
    expect(screen.queryByText(/ни одной точки/)).toBeNull();
    // Чисел ещё нет — ноль был бы неправдой.
    expect(counts()).toEqual([]);
  });

  it("отбор: только на связи, только молчащие; пусто — сказано словами", async () => {
    open();
    await screen.findByText("Молчун");
    fireEvent.click(screen.getByText("На связи · 2"));
    expect(rows()).toEqual(["person-9", "person-5"]);
    fireEvent.click(screen.getByText("Молчат · 2"));
    expect(rows()).toEqual(["person-6", "person-7"]);
    // На карте отбор никого не прячет.
    expect(mockMap.props?.markers).toHaveLength(3);
    api.getVisitors.mockResolvedValue([]);
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 1)]);
    await act(async () => { await client.refetchQueries(); });
    expect(await screen.findByText("Все на связи")).toBeTruthy();
  });

  it("порядок не скачет: на связи, потом пропавшие, потом молчащие; внутри — по имени", () => {
    const people = peopleOnMap([{ id: 7, name: "Молчун" }, { id: 1, name: "Азиз" }], [point(6, "Дилфуза", 90), point(9, "Вера", 14), point(5, "Борис", 0)] as never);
    expect(people.map(p => p.name)).toEqual(["Борис", "Вера", "Дилфуза", "Азиз", "Молчун"]);
  });
});

describe("когда человек отзывался", () => {
  it("утренняя точка, доехавшая только что, — не «на связи»", async () => {
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 180, { createdAt: ago(0) })]);
    open();
    expect(await screen.findByText("Сигнал был 3 ч назад")).toBeTruthy();
    expect(counts()).toEqual([3, 0, 3]);
    expect(mockMap.props?.markers[0].online).toBe(false);
  });

  it("сервер прежней версии отдаёт время без пояса — это Гринвич, а не часы телефона", () => {
    const bare = ago(4).replace("T", " ").slice(0, 19);
    expect(peopleOnMap([], [point(5, "Рустам", 4, { at: bare })] as never)[0].seen?.online).toBe(true);
  });

  it("время идёт само: связь пропала — «на связи» гаснет без единого ответа", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
    api.getVisitors.mockResolvedValue([]);
    api.getAgentLocations.mockResolvedValueOnce([point(5, "Рустам", 3)]).mockRejectedValue(new Error("Network Error"));
    open();
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(screen.getByText("На связи · 3 мин назад")).toBeTruthy();
    expect(counts()).toEqual([1, 1, 0]);
    await act(async () => { await jest.advanceTimersByTimeAsync(13 * 60_000); });
    expect(screen.getByText("Сигнал был 16 мин назад")).toBeTruthy();
    expect(counts()).toEqual([1, 0, 1]);
    jest.useRealTimers();
  });

  it("подменённая точка названа — и в строке, и на карте", async () => {
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 1, { mocked: true })]);
    open();
    expect(await screen.findByText("Точка подменена программой")).toBeTruthy();
    expect(mockMap.props?.markers[0].note).toBe("на связи · 1 мин назад · заряд 40% · точка подменена");
  });
});

describe("связь пропала", () => {
  it("загруженное остаётся на экране, сказано, на какой час", async () => {
    open();
    await screen.findByText("Молчун");
    api.getAgentLocations.mockRejectedValue(new Error("Network Error"));
    await refresh();
    expect(await screen.findByTestId("stale-note", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.getByText("Дилфуза")).toBeTruthy();
  });

  it("не загрузилось ни разу — причина словами и «Повторить»", async () => {
    api.getAgentLocations.mockRejectedValue(new Error("Network Error"));
    open();
    const again = await screen.findByText("Повторить", {}, { timeout: 4000 });
    expect(screen.getByText(/Нет связи/)).toBeTruthy();
    expect(screen.queryByText("Сотрудников пока нет")).toBeNull();
    // Нечего показывать — нет ни карты, ни кнопки «все».
    expect(screen.queryByTestId("map")).toBeNull();
    expect(screen.queryByTestId("show-all")).toBeNull();
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 1)]);
    fireEvent.click(again);
    expect((await screen.findByTestId("person-5")).textContent).toContain("На связи · ");
  });
});

describe("выбор человека", () => {
  it("нажал на строку — карта едет к нему; у молчащего сказано, почему его нет", async () => {
    open();
    fireEvent.click(await screen.findByText("Дилфуза"));
    expect(mockCenter).toHaveBeenCalledWith(expect.anything(), 41.6, 69.2);
    mockCenter.mockClear();
    fireEvent.click(screen.getByText("Молчун"));
    expect(mockCenter).not.toHaveBeenCalled();
    expect(screen.getByText(/выключено авто-слежение/)).toBeTruthy();
  });

  it("со страницы сотрудника карта открывается на нём", async () => {
    mockParams = { agent: "6" };
    open();
    await screen.findByText("Молчун");
    expect(mockMap.props?.focusId).toBe(6);
    expect(row(6).getAttribute("aria-checked")).toBe("true");
    expect(row(5).getAttribute("aria-checked")).toBe("false");
  });

  it("нажали на метку — человек выбран и виден в списке, какой бы ни стоял отбор", async () => {
    open();
    fireEvent.click(await screen.findByText("Молчат · 2"));
    expect(screen.queryByTestId("person-5")).toBeNull();
    act(() => { mockMap.props!.onMarkerPress(5); });
    expect(row(5).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("person-more").textContent).toBe("Место известно с точностью ±14 м");
    // Второе нажатие на строку закрывает подробности.
    fireEvent.click(row(5));
    expect(screen.queryByTestId("person-more")).toBeNull();
  });

  it("страница сотрудника — у директора; у супервайзера её нет", async () => {
    const view = open();
    fireEvent.click(await screen.findByText("Рустам"));
    expect(screen.queryByTestId("person-page")).toBeNull();
    view.unmount();
    signIn("ceo");
    open();
    fireEvent.click(await screen.findByText("Рустам"));
    expect(document.querySelector('[data-testid^="person-"][role] [data-testid="person-page"]')).toBeNull();
    fireEvent.click(screen.getByTestId("person-page"));
    expect(mockPush).toHaveBeenCalledWith("/team/5");
  });
});

describe("карта", () => {
  it("во весь экран и обратно — та же страница, заново не грузится; «назад» на Android сворачивает", async () => {
    const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
    const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, fn) => { listeners.push(fn); return { remove: () => { listeners.splice(listeners.indexOf(fn), 1); } }; });
    const was = Platform.OS;
    (Platform as { OS: string }).OS = "android";
    try {
      open();
      await screen.findByText("Молчун");
      const visible = () => getComputedStyle(screen.getByTestId("tracking-who").parentElement!.parentElement!).display !== "none";
      expect([visible(), listeners.length]).toEqual([true, 0]);
      fireEvent.click(screen.getByTestId("map-big"));
      expect(visible()).toBe(false);
      act(() => { expect(listeners.at(-1)?.({} as never)).toBe(true); });
      expect([visible(), listeners.length, mockMap.mounted]).toEqual([true, 0, 1]);
    } finally { (Platform as { OS: string }).OS = was; spy.mockRestore(); }
  });

  it("«показать всех» — на карту", async () => {
    open();
    await screen.findByText("Молчун");
    fireEvent.click(screen.getByTestId("show-all"));
    expect(mockFit).toHaveBeenCalledTimes(1);
  });
});

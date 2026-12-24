/**
 * «Слежение»: все люди, а не только те, чей телефон прислал точку.
 *
 * Нарочные поломки: строить список по одним точкам — падает «молчащий тоже в
 * списке»; прятать карту при сорвавшемся обновлении — «связь пропала»; брать
 * время приёма вместо времени съёмки — «утренняя точка»; считать время один
 * раз при ответе — «время идёт само».
 */
const mockMap: { props: { markers: { id: number; label: string; note?: string; online?: boolean }[]; focusId?: number } | null } = { props: null };
const mockCenter = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(cb, [cb]); },
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../components/YandexMapView", () => ({
  __esModule: true,
  default: (p: never) => { mockMap.props = p; return require("react").createElement("div", { "data-testid": "map" }); },
  centerOnAgent: (...a: unknown[]) => mockCenter(...a), fitAllMarkers: jest.fn(),
}));
jest.mock("../api", () => ({ getAgentLocations: jest.fn(), getAgentsList: jest.fn() }));

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TrackingScreen from "../../app/(tabs)/tracking";
import { signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { peopleOnMap } from "../lib/people-on-map";

const api = require("../api") as Record<"getAgentLocations" | "getAgentsList", jest.Mock>;
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const point = (agentId: number, agentName: string | undefined, min: number, over = {}) => ({ id: Math.random(), agentId, agentName, lat: `41.${agentId}`, lng: "69.2", accuracy: "14", batteryLevel: 40, createdAt: ago(min), at: ago(min), ...over });
let client: QueryClient;
const open = () => render(<QueryClientProvider client={client}><TrackingScreen /></QueryClientProvider>);
const count = (key: string) => screen.getByTestId(`count-${key}`).textContent;
const refresh = () => act(async () => { await client.refetchQueries({ queryKey: ["agentLocations"] }); });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity } } });
  useLangStore.setState({ lang: "ru" });
  signIn("supervisor");
  mockParams = {};
  mockCenter.mockClear();
  api.getAgentsList.mockReset().mockResolvedValue([{ id: 5, name: "Рустам" }, { id: 6, name: "Дилфуза" }, { id: 7, name: "Молчун" }]);
  api.getAgentLocations.mockReset().mockResolvedValue([point(5, "Рустам", 3), point(6, "Дилфуза", 90), point(9, "Мерч", 1)]);
});
afterEach(() => { client.clear(); });

describe("кто в списке", () => {
  it("молчащий тоже в списке и в счёте, мерчендайзер — из точек", async () => {
    open();
    expect(await screen.findByText("Молчун")).toBeTruthy();
    expect([count("on"), count("off"), count("all")]).toEqual(["2", "2", "4"]);
    expect(screen.getByText("за сутки ни одной точки")).toBeTruthy();
    // На карту — только тех, у кого есть место.
    expect(mockMap.props?.markers.map(m => m.id).sort()).toEqual([5, 6, 9]);
  });

  it("пока точки не приехали, ни про кого не сказано «ни одной точки»", async () => {
    api.getAgentLocations.mockReturnValue(new Promise(() => {}));
    open();
    await waitFor(() => expect(api.getAgentsList).toHaveBeenCalled());
    expect(screen.queryByText(/ни одной точки/)).toBeNull();
    expect(count("all")).toBe("—");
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
    expect(await screen.findByText("3 ч назад")).toBeTruthy();
    expect(count("on")).toBe("0");
    expect(mockMap.props?.markers[0].online).toBe(false);
  });

  it("сервер прежней версии отдаёт время без пояса — это Гринвич, а не часы телефона", () => {
    const bare = ago(4).replace("T", " ").slice(0, 19);
    expect(peopleOnMap([], [point(5, "Рустам", 4, { at: bare })] as never)[0].seen?.online).toBe(true);
  });

  it("время идёт само: связь пропала — «на связи» гаснет без единого ответа", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
    api.getAgentsList.mockResolvedValue([]);
    api.getAgentLocations.mockResolvedValueOnce([point(5, "Рустам", 3)]).mockRejectedValue(new Error("Network Error"));
    open();
    await act(async () => { await jest.advanceTimersByTimeAsync(100); });
    expect(screen.getByText("3 мин назад")).toBeTruthy();
    expect(count("on")).toBe("1");
    await act(async () => { await jest.advanceTimersByTimeAsync(13 * 60_000); });
    expect(screen.getByText("16 мин назад")).toBeTruthy();
    expect(count("on")).toBe("0");
    jest.useRealTimers();
  });

  it("подменённая точка названа — и в строке, и на карте", async () => {
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 1, { mocked: true })]);
    open();
    expect(await screen.findByText("точка подменена")).toBeTruthy();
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
    expect(screen.queryByText("Агентов пока нет")).toBeNull();
    api.getAgentLocations.mockResolvedValue([point(5, "Рустам", 1)]);
    fireEvent.click(again);
    expect(await screen.findByText("На связи")).toBeTruthy();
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
    expect(screen.getAllByText("Дилфуза")).toHaveLength(2);
  });
});

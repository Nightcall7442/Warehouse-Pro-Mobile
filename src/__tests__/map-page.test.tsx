/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Карта слежения: открывается, остаётся, оживает после сбоя и не мигает.
 *
 * Через двенадцать секунд карта пропадала у всех: сторож «карты не загрузились»
 * срабатывал всегда — отметку «открылась» никто не ставил, — и экран навсегда
 * менял живую карту на текст об ошибке.
 *
 * Страница здесь исполняется по-настоящему, как в телефоне; подменены только
 * сами Яндекс Карты.
 *
 * Нарочные поломки: не отмечать «открылась» — падает «не жалуется на связь»;
 * снимать и ставить метки заново — «двигаются, а не рисуются»; вклеить имя как
 * есть — «имя с кавычкой»; открывать ссылки внутри — «ссылка с карты»; пульсировать
 * без конца — «замирает»; поднимать движок вместе с экраном — «сначала вкладка».
 */
jest.mock("../api", () => ({ API_BASE: "https://www.warehouse-pro.uz" }));
jest.mock("../lib/outside", () => ({ openMap: jest.fn() }));
const mockWeb: { props: any; mounted: number; inject: jest.Mock } = { props: null, mounted: 0, inject: jest.fn() };
jest.mock("react-native-webview", () => {
  const R = require("react");
  const W = R.forwardRef((p: any, ref: any) => {
    mockWeb.props = p;
    R.useEffect(() => { mockWeb.mounted += 1; }, []);
    R.useImperativeHandle(ref, () => ({ injectJavaScript: mockWeb.inject }));
    return R.createElement("div", { "data-testid": "map" });
  });
  return { __esModule: true, default: W, WebView: W };
});

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Platform } from "react-native";
import YandexMapView from "../components/YandexMapView";
import { mapPage, markersJson, type MapMarker } from "../lib/map-page";
import { openMap } from "../lib/outside";
import { useLangStore } from "../i18n";

const HERE = { lat: 41.3, lng: 69.24 };
const mark = (id: number, over: Partial<MapMarker> = {}): MapMarker => ({ id, lat: 41 + id / 100, lng: 69, label: "Рустам", note: "на связи", color: "#0a0", online: true, ...over });

/** Исполняет скрипты страницы, как это делает телефон. */
function runPage(html: string, opens = true) {
  const posted: any[] = [], timers: { fn: () => void; ms: number }[] = [], seen: string[] = [];
  const marks = new Map<any, any>();
  let ready = () => {};
  const map = {
    geoObjects: {
      add: (pm: any) => { marks.set(pm, pm); seen.push("add"); },
      remove: (pm: any) => { marks.delete(pm); seen.push("remove"); },
      getBounds: () => "bounds",
    },
    setCenter: (c: number[], z: number) => { seen.push(`center ${c.join()} ${z}`); },
    setBounds: () => { seen.push("fit"); },
  };
  const ymaps = {
    ready: (cb: () => void) => { ready = cb; if (opens) cb(); },
    Map: function () { return map; },
    Placemark: function (at: number[], words: any, look: any) {
      const pm: any = { at, words: { ...words }, look: { ...look } };
      return Object.assign(pm, {
        events: { add: (_: string, fn: () => void) => { pm.click = fn; } },
        geometry: { setCoordinates: (c: number[]) => { pm.at = c; seen.push("move"); } },
        options: { set: (k: string, v: unknown) => { pm.look[k] = v; seen.push("look"); } },
        properties: { set: (k: string, v: unknown) => { pm.words[k] = v; seen.push("words"); } },
      });
    },
  };
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n");
  const win = { ReactNativeWebView: { postMessage: (m: string) => { posted.push(JSON.parse(m)); } }, ymaps };
  const run = new Function("window", "ymaps", "setTimeout", `${scripts}\nreturn { updateMarkers, centerOn, fitAll };`);
  const page = run(win, ymaps, (fn: () => void, ms: number) => timers.push({ fn, ms })) as { updateMarkers: (json: string) => void };
  return {
    posted, seen, marks: () => [...marks.values()], openLate: () => ready(),
    put: (...m: MapMarker[]) => { seen.length = 0; page.updateMarkers(markersJson(m)); },
    after: (ms: number) => { timers.filter(x => x.ms <= ms).forEach(x => x.fn()); },
  };
}
const say = (m: object) => act(() => { mockWeb.props.onMessage({ nativeEvent: { data: JSON.stringify(m) } }); });

/** Кадры экрана: движок карты ждёт двух. */
let waiting: FrameRequestCallback[] = [];
const frame = () => act(() => { const now = waiting; waiting = []; now.forEach(run => run(0)); });
const open = (map: React.ReactElement) => { const view = render(map); frame(); frame(); return view; };

const os = Platform.OS;
beforeAll(() => {
  jest.spyOn(window, "requestAnimationFrame").mockImplementation(run => waiting.push(run));
  jest.spyOn(window, "cancelAnimationFrame").mockImplementation(n => { if (n) waiting[n - 1] = () => {}; });
});
beforeEach(() => { waiting = []; (Platform as any).OS = "android"; useLangStore.setState({ lang: "ru" }); Object.assign(mockWeb, { props: null, mounted: 0, inject: jest.fn() }); jest.clearAllMocks(); });
afterAll(() => { (Platform as any).OS = os; jest.restoreAllMocks(); });

describe("открылась или нет", () => {
  it("открывшаяся карта не жалуется на связь через двенадцать секунд", () => {
    const page = runPage(mapPage("key", HERE, 11));
    page.after(12_000);
    expect(page.posted).toEqual([{ type: "mapReady" }]);
  });

  it("сначала вкладка, потом движок карты: он занимает телефон, и нажатие казалось пустым", () => {
    const { unmount } = render(<YandexMapView markers={[mark(1)]} />);
    expect(mockWeb.mounted).toBe(0);
    // Колёсико на месте карты — с первой же картинки.
    expect(screen.getByRole("progressbar")).toBeTruthy();
    frame();
    expect(mockWeb.mounted).toBe(0);
    frame();
    expect(mockWeb.mounted).toBe(1);
    unmount();

    // Ушли со вкладки раньше — движок не поднимается вовсе.
    render(<YandexMapView markers={[mark(1)]} />).unmount();
    frame(); frame();
    expect(mockWeb.mounted).toBe(1);
  });

  it("не открылась — причина словами и «Повторить»: новая попытка — новая страница", () => {
    open(<YandexMapView markers={[mark(1)]} />);
    const page = runPage(mockWeb.props.source.html, false);
    page.after(12_000);
    page.posted.forEach(say);
    expect(screen.getByText(/Карта не открылась/)).toBeTruthy();
    fireEvent.click(screen.getByText("Повторить"));
    expect(mockWeb.mounted).toBe(2);
    expect(screen.queryByText(/Карта не открылась/)).toBeNull();
    // Новая страница пуста — метки уезжают в неё снова.
    act(() => { mockWeb.props.onLoadEnd(); });
    expect(mockWeb.inject.mock.calls.at(-1)[0]).toContain("updateMarkers(");
  });

  it("открылась позже, чем ждали, — сообщение о сбое уходит, и назад её не прячут", () => {
    open(<YandexMapView markers={[]} />);
    say({ type: "mapError", reason: "timeout" });
    say({ type: "mapReady" });
    expect(screen.queryByText(/Карта не открылась/)).toBeNull();
    say({ type: "mapError", reason: "timeout" });
    expect(screen.queryByText(/Карта не открылась/)).toBeNull();
  });

  it("телефон выгрузил страницу — карта открывается заново, а не белеет", () => {
    open(<YandexMapView markers={[mark(1)]} />);
    act(() => { mockWeb.props.onRenderProcessGone({}); });
    expect(mockWeb.mounted).toBe(2);
    act(() => { mockWeb.props.onContentProcessDidTerminate({}); });
    expect(mockWeb.mounted).toBe(3);
  });
});

describe("метки", () => {
  it("двигаются, а не рисуются заново: открытая подсказка не закрывается", () => {
    const page = runPage(mapPage("key", HERE, 11));
    page.put(mark(1), mark(2));
    const [first] = page.marks();
    page.put(mark(1, { lat: 41.5, note: "3 мин назад" }), mark(2));
    expect(page.marks()[0]).toBe(first);
    expect(first.at).toEqual([41.5, 69]);
    expect(first.words.balloonContentBody).toBe("3 мин назад");
    expect(page.seen.filter(x => x !== "words")).toEqual(["move"]);
    page.put(mark(1, { lat: 41.5, note: "3 мин назад" }), mark(2));
    expect(page.seen).toEqual([]);
  });

  it("ушедший снимается, пропавший гаснет", () => {
    const page = runPage(mapPage("key", HERE, 11));
    page.put(mark(1), mark(2));
    page.put(mark(2, { online: false, color: "#999" }));
    expect(page.marks()).toHaveLength(1);
    expect(page.seen).toEqual(["look", "remove"]);
  });

  it("кто на связи, пульсирует и замирает: вечная пульсация греет телефон, пока карта открыта", () => {
    const icon = (over: Partial<MapMarker>) => decodeURIComponent(JSON.parse(markersJson([mark(1, over)]))[0].icon);
    expect(icon({}).match(/repeatCount="[^"]+"/g)).toEqual(['repeatCount="3"', 'repeatCount="3"']);
    expect(icon({ online: false })).not.toContain("<animate");
    expect(mapPage("key", HERE, 11)).not.toMatch(/setInterval|requestAnimationFrame|infinite/);
  });

  it("общий вид — один раз: дальше приближение принадлежит человеку", () => {
    const page = runPage(mapPage("key", HERE, 11));
    page.put();
    page.put(mark(1), mark(2));
    expect(page.seen).toContain("fit");
    page.put(mark(1, { lat: 42 }), mark(2));
    expect(page.seen).not.toContain("fit");
  });

  it("открыли ради одного — карта сразу на нём", () => {
    const page = runPage(mapPage("key", HERE, 11, 2));
    page.put(mark(1), mark(2));
    expect(page.seen).toContain("center 41.02,69 15");
    expect(page.seen).not.toContain("fit");
  });

  it("метки приехали раньше карты — встанут, когда она откроется", () => {
    const page = runPage(mapPage("key", HERE, 11), false);
    page.put(mark(1));
    expect(page.marks()).toHaveLength(0);
    page.openLate();
    expect(page.marks()).toHaveLength(1);
  });

  it("имя с кавычкой и скобкой — просто имя", () => {
    const page = runPage(mapPage("key", HERE, 11));
    page.put(mark(1, { label: '<img src=x onerror=alert(1)> "Ali" & Co', note: "<b>" }));
    const { words, look } = page.marks()[0];
    expect(words.balloonContentHeader).toBe("<b>&lt;img src=x onerror=alert(1)&gt; &quot;Ali&quot; &amp; Co</b>");
    expect(words.balloonContentBody).toBe("&lt;b&gt;");
    // На метке — только буквы имени: скобке взяться неоткуда.
    expect(decodeURIComponent(look.iconImageHref)).toContain(">IS</text>");
  });

  it("карту раскрыли во весь экран — она подстраивается сама; кнопки «где я» нет", () => {
    const page = mapPage("key", HERE, 11);
    expect(page).toContain('{ autoFitToViewport: "always" }');
    expect(page).not.toContain("geolocationControl");
  });

  it("нажатие на метку называет человека", () => {
    const pressed = jest.fn();
    open(<YandexMapView markers={[mark(4)]} onMarkerPress={pressed} />);
    const page = runPage(mockWeb.props.source.html);
    page.put(mark(4));
    page.marks()[0].click();
    say(page.posted.at(-1));
    expect(pressed).toHaveBeenCalledWith(4);
  });
});

describe("страница внутри приложения", () => {
  const goes = (url: string, isTopFrame?: boolean) => mockWeb.props.onShouldStartLoadWithRequest({ url, isTopFrame });

  it("открыта от имени сайта: ключ карты выписан на него", () => {
    open(<YandexMapView markers={[]} />);
    expect(mockWeb.props.source.baseUrl).toBe("https://www.warehouse-pro.uz");
    expect(goes("https://www.warehouse-pro.uz/")).toBe(true);
    expect(goes("about:blank")).toBe(true);
    expect(openMap).not.toHaveBeenCalled();
  });

  it("ссылка с карты открывается снаружи: здесь обратно было бы не вернуться", () => {
    open(<YandexMapView markers={[]} />);
    expect(goes("https://yandex.uz/maps/?ll=69,41")).toBe(false);
    expect(openMap).toHaveBeenCalledWith("https://yandex.uz/maps/?ll=69,41");
    expect(goes("https://yandex.uz/frame", false)).toBe(true);
  });
});

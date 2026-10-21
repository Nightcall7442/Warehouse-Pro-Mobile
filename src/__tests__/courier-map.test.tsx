/**
 * Курьер на карте супервайзера: подпись и форма метки (lib/map-people,
 * YandexMapView).
 *
 * Курьеры теперь тоже шлют координаты, и на карте все были «Агент #id»
 * одинаковыми кружками. Нарочные поломки: убрать shape у метки — падает
 * «квадратом»; убрать esc() из балуна — падает «имя экранируется».
 */
const mockWebViewProps: Record<string, unknown>[] = [];
const mockInjectJavaScript = jest.fn();
jest.mock("react-native-webview", () => {
  const ReactLib = require("react");
  const WebViewMock = ReactLib.forwardRef(function WebViewMock(props: Record<string, unknown>, ref: unknown) {
    ReactLib.useImperativeHandle(ref, () => ({ injectJavaScript: mockInjectJavaScript }));
    mockWebViewProps.push(props);
    return ReactLib.createElement("div", { "data-testid": "webview" });
  });
  return { __esModule: true, WebView: WebViewMock };
});
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: { yandexMapsApiKey: "test-key" } } } }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

import React from "react";
import { runInNewContext } from "node:vm";
import { render, act } from "@testing-library/react";
import { markerLabel, personName, isCourierPoint } from "../lib/map-people";

const ru = (r: string) => r;
const uz = (_r: string, u: string) => u;

describe("курьер на карте", () => {
  it("подпись: имя и «курьер»; без имени — «Курьер #id»; агент — как был", () => {
    const courier = { agentId: 5, agentName: "Акмал", role: "courier" };
    expect(isCourierPoint(courier)).toBe(true);
    expect(markerLabel(courier, ru)).toBe("Акмал · курьер");
    expect(markerLabel(courier, uz)).toBe("Акмал · kuryer");
    expect(personName({ agentId: 5, role: "courier" }, ru)).toBe("Курьер #5");
    expect(markerLabel({ agentId: 5, role: "courier" }, ru)).toBe("Курьер #5");
    expect(markerLabel({ agentId: 3, agentName: "Вали", role: "agent" }, ru)).toBe("Вали");
    expect(markerLabel({ agentId: 3 }, ru)).toBe("Агент #3");
  });

  describe("метка на WebView", () => {
    const { Platform } = require("react-native");
    let realOS: string;
    beforeAll(() => { realOS = Platform.OS; Platform.OS = "ios"; });
    afterAll(() => { Platform.OS = realOS; });
    beforeEach(() => { mockWebViewProps.length = 0; mockInjectJavaScript.mockClear(); });

    it("курьер — квадратом, агент — кругом", () => {
      const YandexMapView = require("../components/YandexMapView").default;
      render(React.createElement(YandexMapView, {
        markers: [
          { id: 1, lat: 41.31, lng: 69.24, label: "Вали", color: "#4b6cf6", online: true },
          { id: 2, lat: 41.32, lng: 69.25, label: "Акмал · курьер", color: "#2f80ed", online: true, shape: "square" },
        ],
        zoom: 11,
      }));
      act(() => { (mockWebViewProps[0].onLoadEnd as () => void)(); });
      const js = mockInjectJavaScript.mock.calls[0][0] as string;
      const arg = js.slice(js.indexOf("updateMarkers(") + "updateMarkers(".length, js.lastIndexOf("); true;"));
      const markers = JSON.parse(JSON.parse(arg)) as { id: number; svg: string }[];
      const svg = (id: number) => markers.find(m => m.id === id)!.svg;
      // Тело метки — залитая фигура; кольцо «на связи» (fill="none") у обоих круглое.
      expect(svg(2)).toContain('<rect x="4" y="4" width="32" height="32" rx="7" fill="#2f80ed"');
      expect(svg(2)).not.toContain('r="16" fill="#2f80ed"');
      expect(svg(1)).toContain('<circle cx="20" cy="20" r="16" fill="#4b6cf6"');
      expect(svg(1)).not.toContain("<rect");
    });

    it("имя в балуне и подсказке экранируется", () => {
      const YandexMapView = require("../components/YandexMapView").default;
      render(React.createElement(YandexMapView, { markers: [], zoom: 11 }));
      const html = (mockWebViewProps[0].source as { html: string }).html;
      const fn = html.match(/function esc\(s\) \{[\s\S]*?\n {4}\}/);
      expect(fn).not.toBeNull();
      // Функция страницы — в отдельном пустом контексте node: это наш же код из html, не чужой ввод.
      const esc = runInNewContext(`${fn![0]}; esc`, {}) as (s: string) => string;
      expect(esc(`<img src=x onerror="a()">&'`)).toBe("&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;");
      expect(html).toContain("balloonContentHeader: '<b>' + esc(m.label) + '</b>'");
      expect(html).toContain("hintContent: esc(m.label)");
    });
  });
});

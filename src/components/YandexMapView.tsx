import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";
import Constants from "expo-constants";
import Feather from "@expo/vector-icons/Feather";
import { MAP_ORIGIN, mapPage, markersJson, type MapMarker } from "../lib/map-page";
import { openMap } from "../lib/outside";
import { useDrawn } from "../hooks/useDrawn";
import { useThemeColors } from "../store/theme";
import { Radii, Spacing, Typography } from "../theme";
import { PressableScale } from "./Animated";
import { useT } from "../i18n";

export type { MapMarker };

/**
 * The map key, from whichever source actually has one.
 *
 * `??` only falls through on null and undefined, so the placeholder that used to
 * sit in app.json — the literal string "YOUR_YANDEX_MAPS_API_KEY_HERE" — always
 * won, and every build asked Yandex to load the map with a key it would refuse.
 * The tracking screen showed an empty box and nothing said why. Anything that
 * looks like a placeholder is treated here as no key at all, so the same shape
 * of mistake cannot come back silently through a config file.
 */
const configuredKey = String(
  Constants.expoConfig?.extra?.yandexMapsApiKey ?? process.env.EXPO_PUBLIC_YANDEX_MAPS_API_KEY ?? "",
).trim();
/*
  Запасной ключ — тот же, что уходит в веб-сборку.

  На вебе карта супервайзера работала, в APK её не видели: eas.json не
  передавал EXPO_PUBLIC_YANDEX_MAPS_API_KEY ни одному профилю сборки, в
  app.json ключа тоже нет, и приложение уезжало к людям вообще без него.
  Переменная окружения по-прежнему главнее — это правильное место для
  собственного ключа; запасной нужен, чтобы карта не пропадала из-за
  незаполненной настройки сборки.
*/
const FALLBACK_KEY = "dd072e98-24e7-4b2e-b328-2989bd981fa5";
const looksLikePlaceholder = /^(YOUR_|CHANGE|<|xxx)/i.test(configuredKey);
const YANDEX_API_KEY = !configuredKey || looksLikePlaceholder ? FALLBACK_KEY : configuredKey;

/** Середина Ташкента — пока неизвестно, где люди. */
const TASHKENT = { lat: 41.2995, lng: 69.2401 };

interface YandexMapViewProps {
  markers: MapMarker[];
  center?: { lat: number; lng: number };
  zoom?: number;
  /** На ком открыть карту; дальше приближение принадлежит человеку. */
  focusId?: number;
  onMarkerPress?: (id: number) => void;
  style?: object;
}

/*
  Веб. У react-native-webview нет реализации для браузера: веб-сборка
  мобилки (Expo web — из неё снимаются кадры лендинга и руководства)
  показывала вместо карты «React Native WebView does not support this
  platform». Там та же страница — в iframe srcDoc, с тем же мостом:
  ReactNativeWebView.postMessage уходит родителю через parent.postMessage,
  а injectJavaScript выполняется в окне iframe. Экран слежения, кнопка «Все»
  и нажатие на метку работают без правок. srcDoc без sandbox — того же
  источника, что и страница, поэтому окно iframe доступно.
*/
type Injectable = Pick<WebView, "injectJavaScript">;
const WEB_BRIDGE = "<script>window.ReactNativeWebView={postMessage:function(m){parent.postMessage(m,'*')}};</script>";

const WebFrame = React.forwardRef<Injectable, { html: string; onMessage: (e: WebViewMessageEvent) => void; onLoadEnd: () => void }>(
  function WebFrame({ html, onMessage, onLoadEnd }, ref) {
    const frame = useRef<HTMLIFrameElement | null>(null);
    useImperativeHandle(ref, () => ({
      injectJavaScript: (js: string) => {
        const win = frame.current?.contentWindow as (Window & { eval: (code: string) => unknown }) | null | undefined;
        try { win?.eval(js); } catch { /* страница карты ещё не готова — метки уйдут в onLoadEnd */ }
      },
    }), []);
    useEffect(() => {
      const listen = (ev: MessageEvent) => {
        if (ev.source !== frame.current?.contentWindow) return;
        onMessage({ nativeEvent: { data: String(ev.data) } } as WebViewMessageEvent);
      };
      window.addEventListener("message", listen);
      return () => window.removeEventListener("message", listen);
    }, [onMessage]);
    return React.createElement("iframe", {
      ref: frame,
      title: "map",
      srcDoc: html.replace("<head>", "<head>" + WEB_BRIDGE),
      onLoad: onLoadEnd,
      style: { border: 0, width: "100%", height: "100%", display: "block" },
    });
  },
);

/** Сама страница карты и ничего больше; ссылки с неё открываются снаружи — в этом окошке обратно было бы не вернуться. */
function staysInside({ url, isTopFrame }: ShouldStartLoadRequest): boolean {
  if (isTopFrame === false || url.startsWith("about:") || url.replace(/\/$/, "") === MAP_ORIGIN.replace(/\/$/, "")) return true;
  openMap(url);
  return false;
}

const YandexMapView = React.forwardRef<WebView, YandexMapViewProps>(function YandexMapView(
  { markers, center, zoom = 11, focusId, onMarkerPress, style },
  ref
) {
  const webRef = useRef<WebView>(null);
  const t = useT();
  const colors = useThemeColors();
  useImperativeHandle(ref, () => webRef.current as WebView);

  /*
    Движок карты — целый браузер, и первый раз телефон поднимает его в том же
    окне: пока не поднял, на нажатия не отвечает. Вместе с экраном это стоило
    вкладке первой картинки: нажали «Слежение» — и ничего. Поэтому сначала
    вкладка со списком людей, а движок — за ней.
  */
  const drawn = useDrawn();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  /** Новая попытка — новая страница: старая уже не загрузит карты сама. */
  const [attempt, setAttempt] = useState(0);

  // Страница собирается один раз, по первому известному виду: center и zoom
  // пересчитываются из каждого ответа, и карта перезагружалась бы под руками у
  // человека. Объект source тоже один: новый с тем же html Android считает новым.
  const [source] = useState(() => ({ html: mapPage(YANDEX_API_KEY, center ?? markers[0] ?? TASHKENT, zoom, focusId), baseUrl: MAP_ORIGIN }));

  // Метки приезжают вставкой в уже открытую страницу; пока она не загрузилась,
  // последняя выдача ждёт здесь и уходит в onLoadEnd.
  const json = useMemo(() => markersJson(markers), [markers]);
  const latest = useRef(json);
  const loaded = useRef(false);
  const push = useCallback(() => {
    webRef.current?.injectJavaScript(`updateMarkers(${JSON.stringify(latest.current)}); true;`);
  }, []);
  useEffect(() => {
    if (json === latest.current) return;
    latest.current = json;
    if (loaded.current) push();
  }, [json, push]);
  const onLoadEnd = useCallback(() => { loaded.current = true; push(); }, [push]);

  const reopen = useCallback(() => {
    loaded.current = false;
    setState("loading");
    setAttempt(n => n + 1);
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let data: { type?: string; id?: number };
    try { data = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (data.type === "markerClick" && typeof data.id === "number") onMarkerPress?.(data.id);
    // Карта могла открыться и позже, чем её ждали, — тогда сообщение о сбое уходит.
    if (data.type === "mapReady") setState("ready");
    if (data.type === "mapError") setState(was => (was === "ready" ? was : "failed"));
  }, [onMarkerPress]);

  return (
    <View style={[{ flex: 1 }, style]}>
      {Platform.OS === "web" ? (
        <WebFrame key={attempt} ref={webRef as unknown as React.Ref<Injectable>} html={source.html} onMessage={onMessage} onLoadEnd={onLoadEnd} />
      ) : drawn && (
        <WebView
          key={attempt}
          ref={webRef}
          source={source}
          style={{ flex: 1, backgroundColor: "transparent" }}
          javaScriptEnabled
          allowsInlineMediaPlayback
          scrollEnabled={false}
          onMessage={onMessage}
          onLoadEnd={onLoadEnd}
          // Телефону не хватило памяти, и он выгрузил страницу: без этого на
          // месте карты до закрытия приложения оставался белый прямоугольник.
          onRenderProcessGone={reopen}
          onContentProcessDidTerminate={reopen}
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={staysInside}
        />
      )}
      {state === "loading" && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <ActivityIndicator color={colors.accent.primary} />
        </View>
      )}
      {state === "failed" && (
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.xl, backgroundColor: colors.bg.elevated }]}>
          <Feather name="map" size={26} color={colors.text.muted} />
          <Text style={{ textAlign: "center", fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 19, color: colors.text.secondary }}>
            {t("Карта не открылась: нет связи с Яндекс Картами. Список людей ниже работает и без неё.", "Xarita ochilmadi: Yandex Xarita bilan aloqa yo'q. Pastdagi ro'yxat usiz ham ishlaydi.")}
          </Text>
          <PressableScale onPress={reopen} haptic="light" style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: Spacing.xl, borderRadius: Radii.full, backgroundColor: colors.brand.primary }}>
            <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.brand.ink }}>{t("Повторить", "Qayta urinish")}</Text>
          </PressableScale>
        </View>
      )}
    </View>
  );
});

export default YandexMapView;

export function centerOnAgent(webRef: React.RefObject<WebView | null>, lat: number, lng: number) {
  webRef.current?.injectJavaScript(`centerOn(${lat}, ${lng}, 15);`);
}

export function fitAllMarkers(webRef: React.RefObject<WebView | null>) {
  webRef.current?.injectJavaScript(`fitAll();`);
}

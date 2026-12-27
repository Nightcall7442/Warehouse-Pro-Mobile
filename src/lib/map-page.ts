/**
 * Страница карты слежения — без меток, метки приезжают в неё отдельно.
 *
 * Раньше страница собиралась заново на каждый ответ опроса: карта моргала и
 * теряла приближение. Потом метки стали приезжать вставкой, но снимались и
 * ставились все разом — открытая подсказка закрывалась, пока её читали. Теперь
 * метка заводится один раз, дальше меняется только то, что изменилось.
 */
import { API_BASE } from "../api";
import { shopInitials } from "./shop-avatar";

/**
 * Адрес страницы. Своего у неё нет, а ключ Яндекс Карт отдаёт карту только
 * сайту, на который выписан: без адреса на телефоне был пустой прямоугольник.
 */
export const MAP_ORIGIN = API_BASE;

/** Сколько ждать карту, прежде чем сказать, что её нет. */
const WAIT_MS = 12_000;

export interface MapMarker {
  id: number;
  lat: number;
  lng: number;
  label: string;
  /** Вторая строка подсказки: «на связи · заряд 40%». */
  note?: string;
  color: string;
  online?: boolean;
}

/** Имя пишет человек: кавычка или угловая скобка в нём ломали подсказку и саму метку. */
export function esc(text: string): string {
  return text.replace(/[&<>"]/g, c => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
}

/**
 * Человек на связи пульсирует трижды и замирает. Без конца — это перерисовка всего
 * экрана шестьдесят раз в секунду, пока карта открыта: телефон грелся бы, а список
 * под картой дёргался. Кто на связи, видно и так: пропавшие серые.
 */
const PULSE = `dur="1.8s" repeatCount="3"`;

function pin(m: MapMarker): string {
  const pulse = m.online
    ? `<circle cx="20" cy="20" r="16" fill="none" stroke="${m.color}" stroke-width="1.5" opacity="0.5">` +
      `<animate attributeName="r" from="16" to="23" ${PULSE}/>` +
      `<animate attributeName="opacity" from="0.5" to="0" ${PULSE}/></circle>`
    : "";
  // Две буквы, как в списке: по одной «Мадину» от «Музаффара» не отличить.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${pulse}` +
    `<circle cx="20" cy="20" r="16" fill="${m.color}" stroke="white" stroke-width="3"/>` +
    `<text x="20" y="24.5" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="700" font-size="13">${esc(shopInitials(m.label))}</text></svg>`
  );
}

/** Метки строкой — такими, какими их ждёт updateMarkers на странице. */
export function markersJson(markers: readonly MapMarker[]): string {
  return JSON.stringify(markers.map(m => ({
    id: m.id, lat: m.lat, lng: m.lng, name: esc(m.label), note: esc(m.note ?? ""),
    icon: "data:image/svg+xml," + encodeURIComponent(pin(m)),
  })));
}

/** focusId — на ком открыть карту; без него первым показывается общий вид. */
export function mapPage(key: string, center: { lat: number; lng: number }, zoom: number, focusId?: number): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; }</style>
  <script>
    function post(message) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }
    // Карты не загрузились — экран скажет это словами, а не останется белым.
    function report(reason) { post({ type: "mapError", reason: reason }); }
    var opened = false;
    setTimeout(function () { if (!opened) report("timeout"); }, ${WAIT_MS});
  </script>
  <script src="https://api-maps.yandex.ru/2.1/?apikey=${key}&lang=ru_RU" onerror="report('script')"></script>
  <script>
    var markers = [];
    var marks = {};
    var map;
    var didFit = false;

    function hint(m) {
      return { balloonContentHeader: "<b>" + m.name + "</b>", balloonContentBody: m.note, hintContent: m.name };
    }

    function put(m) {
      var was = marks[m.id];
      if (!was) {
        var pm = new ymaps.Placemark([m.lat, m.lng], hint(m), {
          iconLayout: "default#imageWithContent", iconImageHref: m.icon,
          iconImageSize: [40, 40], iconImageOffset: [-20, -20], balloonPanelMaxMapArea: 0
        });
        pm.events.add("click", function () { post({ type: "markerClick", id: m.id }); });
        map.geoObjects.add(pm);
        marks[m.id] = { pm: pm, now: m };
        return;
      }
      if (was.now.lat !== m.lat || was.now.lng !== m.lng) was.pm.geometry.setCoordinates([m.lat, m.lng]);
      if (was.now.icon !== m.icon) was.pm.options.set("iconImageHref", m.icon);
      if (was.now.note !== m.note || was.now.name !== m.name) {
        var words = hint(m);
        for (var k in words) was.pm.properties.set(k, words[k]);
      }
      was.now = m;
    }

    function renderMarkers() {
      var here = {};
      markers.forEach(function (m) { here[m.id] = true; put(m); });
      Object.keys(marks).forEach(function (id) {
        if (here[id]) return;
        map.geoObjects.remove(marks[id].pm);
        delete marks[id];
      });
      // Общий вид — один раз: дальше приближение принадлежит человеку.
      if (!didFit && markers.length > 0) {
        didFit = true;
        var first = marks[${focusId ?? "null"}];
        if (first) map.setCenter([first.now.lat, first.now.lng], 15);
        else fitAll();
      }
    }

    // Разбор здесь, а не вклейка снаружи: имя человека — чужой текст.
    function updateMarkers(json) {
      markers = JSON.parse(json) || [];
      if (map) renderMarkers();
    }

    function centerOn(lat, lng, zoom) {
      if (map) map.setCenter([lat, lng], zoom || 15);
    }

    function fitAll() {
      if (!map || markers.length === 0) return;
      if (markers.length === 1) map.setCenter([markers[0].lat, markers[0].lng], 14);
      else map.setBounds(map.geoObjects.getBounds(), { checkZoomRange: true, zoomMargin: 40 });
    }

    if (window.ymaps) ymaps.ready(function () {
      // Карту раскрывают во весь экран — за размером она следит сама. Кнопки «где я» нет:
      // места телефона страница не знает и ставила бы человека туда, где стоит его провайдер.
      map = new ymaps.Map("map", { center: [${center.lat}, ${center.lng}], zoom: ${zoom}, controls: ["zoomControl"] }, { autoFitToViewport: "always" });
      opened = true;
      post({ type: "mapReady" });
      renderMarkers();
    });
  </script>
</head>
<body><div id="map"></div></body>
</html>`;
}

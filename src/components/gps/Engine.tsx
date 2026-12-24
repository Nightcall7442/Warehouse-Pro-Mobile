/** Невидимая страница, которая спрашивает у движка телефона, где он. */
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { API_BASE } from "../../api";
import type { EngineAsk, Fix } from "../../lib/fix";

const page = (waitMs: number) => `<script>
var say = function (v) { window.ReactNativeWebView.postMessage(JSON.stringify(v)); };
navigator.geolocation.getCurrentPosition(
  function (p) { say({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp }); },
  function () { say(null); },
  { enableHighAccuracy: true, timeout: ${waitMs}, maximumAge: 60000 });
</script>`;

function parse(data: string): Fix | null {
  try {
    const p = JSON.parse(data) as { latitude: number; longitude: number; accuracy: number; at: number } | null;
    return p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? { coords: { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy }, timestamp: p.at } : null;
  } catch {
    return null;
  }
}

export function Engine({ ask }: { ask: EngineAsk }) {
  const nothing = () => ask.done(null);
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0.01 }}>
      {/* baseUrl — https: на странице без адреса движок о месте не говорит. */}
      <WebView source={{ html: page(ask.waitMs), baseUrl: API_BASE }} originWhitelist={["*"]} geolocationEnabled
        onMessage={e => ask.done(parse(e.nativeEvent.data))} onError={nothing} onRenderProcessGone={nothing} />
    </View>
  );
}

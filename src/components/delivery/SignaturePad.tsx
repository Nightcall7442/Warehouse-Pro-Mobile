import { useEffect, useState } from "react";
import { View, Text, Pressable, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Polyline } from "react-native-svg";
import { Feather } from "@expo/vector-icons";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Typography, Radii, soft } from "../../theme";
import { useT } from "../../i18n";
import { normalizeSignature, type RawPoint, type Signature } from "../../lib/delivery-proof";

/*
  Подпись пальцем.

  Росчерки копятся в точках экрана, а наружу уходят уже в рамке 0..1000
  (normalizeSignature из копии контракта веба): сервер принимает только такую
  подпись, и карточка заказа в вебе рисует её в той же рамке — независимо от
  того, на каком экране расписывались.

  Жест — из react-native-gesture-handler, а не PanResponder: в шторке с
  прокруткой PanResponder отдавал вертикальный росчерк прокрутке, и подпись
  рвалась на первой же букве «у». runOnJS — точек немного, а состояние
  экрана проще держать в JS. Наружу подпись уходит, когда палец поднят:
  на каждую точку пересчитывать рамку незачем.
*/

export function SignaturePad({ onChange, height = 170 }: {
  /** Подпись в рамке 0..1000; null — пусто (стёрли или ещё не расписались). */
  onChange: (signature: Signature | null) => void;
  height?: number;
}) {
  const colors = useThemeColors();
  const { isDark } = useThemeStore();
  const t = useT();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [strokes, setStrokes] = useState<RawPoint[][]>([]);
  // Палец на поле: подпись наружу — когда штрих закончен, а не на каждую точку.
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    if (!drawing) onChange(normalizeSignature(strokes, size.w, size.h));
  }, [drawing, strokes, size, onChange]);

  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin(e => {
      setDrawing(true);
      setStrokes(prev => [...prev, [{ x: e.x, y: e.y }]]);
    })
    .onUpdate(e => {
      setStrokes(prev => {
        const last = prev[prev.length - 1];
        return last ? [...prev.slice(0, -1), [...last, { x: e.x, y: e.y }]] : prev;
      });
    })
    .onFinalize(() => setDrawing(false));

  const clear = () => setStrokes([]);

  const onLayout = (e: LayoutChangeEvent) => {
    setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  };

  const empty = strokes.length === 0;
  return (
    <View>
      <GestureDetector gesture={pan}>
        <View
          testID="signature-pad"
          onLayout={onLayout}
          accessibilityLabel={t("Поле для подписи", "Imzo maydoni")}
          style={{ height, borderRadius: Radii.lg, backgroundColor: colors.bg.input, overflow: "hidden", ...soft(isDark).inset }}
        >
          <Svg width="100%" height="100%">
            {strokes.map((s, i) => (
              <Polyline
                key={i}
                // Точка-касание — тоже штрих: рисуется коротким отрезком, иначе её не видно.
                points={(s.length === 1 ? [s[0], { x: s[0].x + 1, y: s[0].y }] : s).map(p => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke={colors.text.primary}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </Svg>
          {empty && (
            <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.tertiary }}>
                {t("Распишитесь пальцем", "Barmoq bilan imzo qo'ying")}
              </Text>
            </View>
          )}
        </View>
      </GestureDetector>
      {!empty && (
        <Pressable
          onPress={clear}
          accessibilityRole="button"
          hitSlop={6}
          style={{ alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 8 }}
        >
          <Feather name="rotate-ccw" size={14} color={colors.text.secondary} />
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary }}>{t("Стереть", "O'chirish")}</Text>
        </Pressable>
      )}
    </View>
  );
}

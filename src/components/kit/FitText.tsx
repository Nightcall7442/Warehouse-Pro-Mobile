/**
 * Надпись в одну строку: не помещается — становится мельче, а не обрезается.
 * Суммы, кнопки, заголовки.
 *
 * В React Native для этого есть adjustsFontSizeToFit, но на Android он ищет
 * размер перебором и на каждом шаге округляет вниз. Места вдоволь, а «Войти» на
 * части телефонов выходило на 14 % мельче задуманного; нижний предел там и вовсе
 * не действует.
 *
 * Здесь надпись стоит во весь размер, а место и она сама измеряются до показа, в
 * том же кадре. Не хватает — уменьшается ровно настолько, насколько не хватает.
 */
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Platform, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { useContentWidth } from "../../hooks/useContentWidth";

type Side = "left" | "center" | "right";
const PLACE = { left: "flex-start", center: "center", right: "flex-end" } as const;
const FROM = { left: "0% 50%", center: "50% 50%", right: "100% 50%" } as const;
/** Меньше половины точки — округление, а не нехватка места. */
const CLOSE = 0.5;
/** scroll — только так надпись узнаёт свою настоящую ширину, а не ширину места. В браузере это полоса прокрутки. */
const OPEN = Platform.OS === "web" ? "hidden" : "scroll";

export function FitText({ side = "left", least = 0.1, box, style, children, ...rest }: Omit<TextProps, "numberOfLines" | "adjustsFontSizeToFit" | "minimumFontScale" | "onLayout"> & {
  /** К какому краю прижата. */
  side?: Side;
  /** Мельче этой доли не станет, дальше многоточие — для имён. У сумм предела нет: отрезанная цифра хуже мелкой. */
  least?: number;
  /** Место надписи среди соседей: flex, отступ. */
  box?: StyleProp<ViewStyle>;
}) {
  const column = useContentWidth();
  const room = useRef<View>(null);
  const line = useRef<Text>(null);
  // null — экран скрыт, измерить нечего: пока ужимает система, пусть и грубо.
  const [scale, setScale] = useState<number | null>(1);
  const hidden = scale === null;

  const weigh = useCallback(() => {
    room.current?.measure((_x, _y, has, high) => {
      if (!(has > 0 || high > 0)) { if (Platform.OS !== "web") setScale(null); return; }
      line.current?.measure((_lx, _ly, wide, tall) => {
        if (!(wide > 0 && tall > 0)) return;
        // Уже уменьшенная надпись отвечает уменьшенным размером. Высота у неё и у места одна — по ней виден настоящий.
        const whole = wide * (high / tall);
        const next = whole > has + CLOSE ? Math.max(has / whole, 0.1) : 1;
        setScale(was => (was !== null && Math.abs(was - next) < 0.005 ? was : next));
      });
    });
  }, []);
  useLayoutEffect(() => { if (!hidden) weigh(); }, [weigh, hidden, scale, children, style, column]);

  return (
    <View ref={room} onLayout={e => { if (!(e.nativeEvent.layout.width > 0)) return; if (hidden) setScale(1); else weigh(); }}
      style={[{ flexDirection: "row", justifyContent: PLACE[side], overflow: OPEN }, box]}>
      <Text ref={line} {...rest} numberOfLines={1} adjustsFontSizeToFit={hidden}
        style={[style, { flexShrink: 0, maxWidth: hidden ? "100%" : `${Math.round(100 / least)}%` }, scale !== null && scale < 1 ? { transform: [{ scale }], transformOrigin: FROM[side] } : null]}>
        {children}
      </Text>
    </View>
  );
}

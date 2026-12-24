/**
 * Строка, которую можно сдвинуть влево: под ней — быстрые действия.
 *
 * Это добавка, а не единственная дверь: всё, что под строкой, есть и на экране,
 * куда она ведёт. Открыта всегда одна — следующая закрывает прежнюю.
 */
import React, { useRef } from "react";
import { Pressable, Text, View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Typography } from "../../theme";
import { haptic } from "../../lib/haptics";

export interface SwipeAction { key: string; icon: keyof typeof Feather.glyphMap; label: string; tone: "brand" | "success" | "info" | "warning"; onPress: () => void }

const CELL = 78;
let opened: SwipeableMethods | null = null;

export function SwipeRow({ actions, children }: { actions: readonly SwipeAction[]; children: React.ReactNode }) {
  const colors = useThemeColors();
  const row = useRef<SwipeableMethods>(null);
  if (actions.length === 0) return <>{children}</>;
  return (
    <Swipeable
      ref={row} friction={1.4} rightThreshold={CELL * 0.6} overshootRight={false} dragOffsetFromRightEdge={16}
      onSwipeableWillOpen={() => {
        if (opened !== row.current) opened?.close();
        opened = row.current;
        haptic("light");
      }}
      onSwipeableClose={() => { if (opened === row.current) opened = null; }}
      childrenContainerStyle={{ backgroundColor: colors.bg.card }}
      renderRightActions={(_progress, _shift, methods) => (
        <View style={{ flexDirection: "row", width: CELL * actions.length }}>
          {actions.map(a => {
            const [bg, ink] = a.tone === "brand" ? [colors.brand.primary, colors.brand.ink] : [colors.status[`${a.tone}Dim`], colors.status[`${a.tone}Ink`]];
            return (
              <Pressable key={a.key} accessibilityRole="button" accessibilityLabel={a.label} onPress={() => { methods.close(); a.onPress(); }}
                style={{ width: CELL, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: bg }}>
                <Feather name={a.icon} size={19} color={ink} />
                <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontFamily: Typography.fontSemibold, fontSize: 11.5, color: ink }}>{a.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    >
      {children}
    </Swipeable>
  );
}

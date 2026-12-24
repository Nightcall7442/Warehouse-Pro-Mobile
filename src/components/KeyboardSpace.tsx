import React from "react";
import { KeyboardAvoidingView, type StyleProp, type ViewStyle } from "react-native";

/**
 * Экран с полями: содержимое поднимается над клавиатурой.
 *
 * Отступ нужен и на Android: окно рисуется под системными полосами и само под
 * клавиатурой не сжимается. Здесь стояло «только для iPhone», и нижние поля —
 * сумма, причина, адрес — набирали вслепую.
 */
export function KeyboardSpace({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <KeyboardAvoidingView behavior="padding" style={[{ flex: 1 }, style]}>{children}</KeyboardAvoidingView>;
}

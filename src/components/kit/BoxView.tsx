/** Обычный View, который говорит, где он встал: для ряда, где таких много. Почему не просто onLayout — см. useBox. */
import React, { useRef } from "react";
import { View, type LayoutRectangle, type ViewProps } from "react-native";
import { useBox } from "../../hooks/useBox";

export function BoxView({ onBox, ...rest }: Omit<ViewProps, "onLayout"> & { onBox: (box: LayoutRectangle) => void }) {
  const node = useRef<View>(null);
  const onLayout = useBox(node, onBox);
  return <View {...rest} ref={node} onLayout={onLayout} />;
}

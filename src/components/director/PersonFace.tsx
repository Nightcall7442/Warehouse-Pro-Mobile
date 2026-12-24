/** Лицо сотрудника: инициалы на своём цвете и точка — на связи он или нет. */
import React from "react";
import { View } from "react-native";
import { useThemeColors } from "../../store/theme";
import { ShopAvatar } from "../kit/ShopAvatar";

export function PersonFace({ id, name, photo, size = 44, online }: { id: number; name: string; photo?: string | null; size?: number; /** Не передали — точки нет: у офиса и курьера её не с чего взять. */ online?: boolean }) {
  const colors = useThemeColors();
  return (
    <View>
      <ShopAvatar id={id} name={name} photo={photo} size={size} />
      {online === undefined ? null : (
        <View style={{ position: "absolute", right: -3, bottom: -3, width: 15, height: 15, borderRadius: 8, borderWidth: 2.5, borderColor: colors.bg.card, backgroundColor: online ? colors.status.success : colors.text.tertiary }} />
      )}
    </View>
  );
}

/** Лицо магазина в строке: фотография, а без неё — плашка своего цвета с инициалами. */
import React from "react";
import { Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Feather from "@expo/vector-icons/Feather";
import { shopInitials, shopTile } from "../../lib/shop-avatar";
import { Typography } from "../../theme";
import { SecureImage } from "../SecureImage";

export const ShopAvatar = React.memo(function ShopAvatar({ id, name, photo, size = 44 }: { id: number; name: string; photo?: string | null; size?: number }) {
  const [from, to] = shopTile(id);
  const initials = shopInitials(name);
  return (
    // Плашка лежит и под фотографией: пока та грузится, строка не моргает пустотой.
    <View style={{ width: size, height: size, borderRadius: size * 0.3, borderCurve: "continuous", overflow: "hidden" }}>
      <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        {initials
          ? <Text maxFontSizeMultiplier={1} style={{ fontFamily: Typography.fontBold, fontSize: Math.round(size * 0.36), color: "#ffffff" }}>{initials}</Text>
          : <Feather name="shopping-bag" size={Math.round(size * 0.42)} color="#ffffff" />}
      </LinearGradient>
      {photo ? <SecureImage quiet uri={photo} style={{ position: "absolute", top: 0, left: 0, width: size, height: size }} resizeMode="cover" /> : null}
    </View>
  );
});

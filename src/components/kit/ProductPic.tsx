/** Фото товара в строке списка; нет фото — значок упаковки на том же месте. */
import React from "react";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors } from "../../store/theme";
import { Radii } from "../../theme";
import { SecureImage } from "../SecureImage";
import { useWell } from "./tone";

export const ProductPic = React.memo(function ProductPic({ photo, size = 52 }: { photo?: string | null; size?: number }) {
  const colors = useThemeColors();
  const well = useWell();
  return (
    <View style={{ width: size, height: size, borderRadius: Radii.md, borderCurve: "continuous", overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: well }}>
      {photo
        ? <SecureImage uri={photo} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
        : <Feather name="package" size={Math.round(size * 0.42)} color={colors.text.tertiary} />}
    </View>
  );
});

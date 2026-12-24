/** Камера полосой над товарами: каждая коробка — плюс один, список при этом виден. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { CameraView } from "expo-camera";
import Feather from "@expo/vector-icons/Feather";
import type { Product } from "../../../api";
import { useScanGate } from "../../../hooks/useScanGate";
import { useT } from "../../../i18n";
import { PRODUCT_CODES } from "../../../lib/barcode";
import { findScanned, parseStock } from "../../../lib/cart";
import { haptic } from "../../../lib/haptics";
import { dots } from "../../../lib/text";
import { formatQty } from "../../../lib/units";
import { notify } from "../../../store/toast";
import { useThemeColors } from "../../../store/theme";
import { Radii, Spacing, Typography } from "../../../theme";
import { PressableScale } from "../../Animated";

/** Что ответил последний код: список под камерой далеко, прибавилось ли — не видно. */
type Said = { kind: "added" | "over"; product: Product } | { kind: "none"; code: string } | null;

export function ScanStrip({ products, values, onAdd, onClose }: {
  products: readonly Product[] | undefined;
  values: ReadonlyMap<number, number>;
  onAdd: (product: Product) => void;
  onClose: () => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const [torch, setTorch] = useState(false);
  const [said, setSaid] = useState<Said>(null);

  // Одна коробка в кадре — один плюс, сколько бы её ни держали (useScanGate).
  const onScanned = useScanGate(code => {
    const product = findScanned(products ?? [], code);
    if (!product) { haptic("error"); setSaid({ kind: "none", code }); return; }
    const stock = parseStock(product.available);
    const over = stock !== null && (values.get(product.id) ?? 0) + 1 > stock;
    haptic(over ? "error" : "success");
    setSaid({ kind: over ? "over" : "added", product });
    if (!over) onAdd(product);
  });

  // Главное — вперёд: длинное название обрежется, а сколько набрано — останется.
  const words = !said ? t("Каждый скан — плюс единица", "Har bir skan — bittadan qo'shadi")
    : said.kind === "none" ? t(`Код ${said.code} не найден`, `${said.code} kodi topilmadi`)
    : dots(said.kind === "over" ? t("Больше на складе нет", "Omborda boshqa yo'q") : t(`В заказе ${formatQty(values.get(said.product.id) ?? 0)}`, `Buyurtmada ${formatQty(values.get(said.product.id) ?? 0)}`), said.product.name);
  const round = (icon: "zap" | "x", label: string, onPress: () => void, testID: string, on = false) => (
    <PressableScale testID={testID} onPress={onPress} haptic="light" accessibilityLabel={label} accessibilityState={{ selected: on }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#ffffff" : "rgba(0,0,0,0.55)" }}>
      <Feather name={icon} size={19} color={on ? "rgba(0,0,0,0.85)" : "#ffffff"} />
    </PressableScale>
  );
  return (
    <View style={{ height: 180, marginHorizontal: Spacing.lg, marginBottom: 10, borderRadius: Radii.xl, borderCurve: "continuous", overflow: "hidden", backgroundColor: "rgba(0,0,0,0.85)" }}>
      <CameraView style={{ flex: 1 }} enableTorch={torch} onBarcodeScanned={onScanned} barcodeScannerSettings={PRODUCT_CODES}
        onMountError={() => { notify.error(t("Камера не запустилась. Попробуйте ещё раз.", "Kamera ishga tushmadi. Qayta urinib ko'ring.")); onClose(); }} />
      <View style={{ position: "absolute", top: Spacing.sm, right: Spacing.sm, flexDirection: "row", gap: Spacing.sm }}>
        {round("zap", t("Фонарик", "Chiroq"), () => setTorch(v => !v), "picker-scan-torch", torch)}
        {round("x", t("Закрыть камеру", "Kamerani yopish"), onClose, "picker-scan-close")}
      </View>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm, minHeight: 40, paddingHorizontal: Spacing.base, backgroundColor: "rgba(0,0,0,0.6)" }}>
        {said ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: said.kind === "added" ? colors.status.success : colors.status.danger }} /> : null}
        <Text testID="picker-scanned" accessibilityLiveRegion="polite" numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: "#ffffff" }}>{words}</Text>
      </View>
    </View>
  );
}

/**
 * Сканер.
 *
 * Читает товары один за другим: найденный ложится карточкой внизу, оттуда — в
 * заказ, а камера уже смотрит на следующий. Раньше экран находил один товар и
 * замирал до перезапуска, а каждое «Заказать» начинало отдельный заказ.
 */
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { CameraView } from "expo-camera";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FadeInItem, PressableScale } from "../../src/components/Animated";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { TopBar } from "../../src/components/kit/TopBar";
import { CartBar } from "../../src/components/order/CartBar";
import { ScanResult } from "../../src/components/scan/ScanResult";
import { ScanWindow } from "../../src/components/scan/ScanWindow";
import { useCameraAccess } from "../../src/hooks/useCameraAccess";
import { useCatalog } from "../../src/hooks/useCatalog";
import { useScanGate } from "../../src/hooks/useScanGate";
import { useScannedProduct } from "../../src/hooks/useScannedProduct";
import { useT } from "../../src/i18n";
import { PRODUCT_CODES } from "../../src/lib/barcode";
import { useCartSummary } from "../../src/store/cart";
import { useThemeColors } from "../../src/store/theme";
import { Radii, Spacing, Typography, safeBottomPadding } from "../../src/theme";

function RoundButton({ icon, label, onPress, on }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; on?: boolean }) {
  return (
    <PressableScale onPress={onPress} haptic="light" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#ffffff" : "rgba(0,0,0,0.45)" }}>
      <Feather name={icon} size={20} color={on ? "rgba(0,0,0,0.9)" : "#ffffff"} />
    </PressableScale>
  );
}

export default function ScannerScreen() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const router = useRouter();
  const t = useT();
  const { products } = useCatalog();
  const { scanned, look, clear } = useScannedProduct(products);
  const onRead = useScanGate(look);
  const camera = useCameraAccess();
  const cart = useCartSummary();
  const [torch, setTorch] = useState(false);
  const [broken, setBroken] = useState(false);

  /*
    Камера живёт только пока экран открыт. Сканер — вкладка, а вкладки не
    размонтируются: предпросмотр ел бы батарею до вечера, пока агент работает в
    других разделах.
  */
  const [open, setOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    setOpen(true);
    return () => { setOpen(false); setTorch(false); };
  }, []));

  const title = t("Сканер", "Skaner");
  const close = () => { clear(); router.back(); };
  const search = () => { clear(); router.navigate("/(tabs)/catalog"); };

  if (camera.state !== "open" || broken) {
    const blocked = camera.state === "blocked";
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
        <TopBar title={title} onBack={close} />
        {camera.state === "unknown" ? null : (
          <>
            <EmptyNote
              icon="camera-off" title={broken ? t("Камера не запустилась", "Kamera ishga tushmadi") : t("Нет доступа к камере", "Kameraga ruxsat yo'q")}
              text={broken ? t("Бывает, что её занимает другая программа.", "Uni boshqa dastur band qilgan bo'lishi mumkin.")
                : blocked ? t("Телефон больше не спрашивает разрешения — включите камеру в настройках программы.", "Telefon endi ruxsat so'ramaydi — kamerani dastur sozlamalarida yoqing.")
                : t("Без неё штрих-код не прочитать.", "Usiz shtrix-kodni o'qib bo'lmaydi.")}
              action={broken ? t("Повторить", "Qayta urinish") : blocked ? t("Открыть настройки", "Sozlamalarni ochish") : t("Разрешить", "Ruxsat berish")}
              onAction={broken ? () => setBroken(false) : camera.allow}
            />
            <PressableScale onPress={search} style={{ alignSelf: "center", minHeight: 44, paddingHorizontal: Spacing.lg, justifyContent: "center", marginTop: -Spacing.xxl }}>
              <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.md, color: colors.text.secondary }}>{t("Искать по названию", "Nomi bo'yicha qidirish")}</Text>
            </PressableScale>
          </>
        )}
      </View>
    );
  }

  const corners = scanned?.kind === "found" ? colors.status.success : scanned && scanned.kind !== "looking" ? colors.status.danger : "#ffffff";
  const windowTop = insets.top + 64 + Math.round(height * 0.07);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {open && <CameraView style={StyleSheet.absoluteFill} enableTorch={torch} onBarcodeScanned={onRead} onMountError={() => setBroken(true)} barcodeScannerSettings={PRODUCT_CODES} />}
      <ScanWindow top={windowTop} color={corners} />

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: insets.top + Spacing.sm, paddingHorizontal: Spacing.lg }}>
        <RoundButton icon="arrow-left" label={t("Назад", "Orqaga")} onPress={close} />
        <Text accessibilityRole="header" style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.lg, color: "#ffffff" }}>{title}</Text>
        <RoundButton icon="zap" label={t("Фонарик", "Chiroq")} on={torch} onPress={() => setTorch(v => !v)} />
      </View>

      {scanned ? null : (
        <Text style={{ position: "absolute", left: Spacing.xl, right: Spacing.xl, top: windowTop - 34, textAlign: "center", fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: "#ffffff" }}>
          {t("Наведите камеру на штрих-код", "Kamerani shtrix-kodga qarating")}
        </Text>
      )}

      {/* Нижняя панель. Отступ снизу — по системной полосе телефона: числом он прятал кнопку под жестами и тремя кнопками Android. */}
      {scanned || cart.count > 0 ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, gap: Spacing.md, paddingTop: Spacing.lg, paddingHorizontal: Spacing.lg, paddingBottom: safeBottomPadding(insets.bottom, Spacing.lg), borderTopLeftRadius: Radii.xxl, borderTopRightRadius: Radii.xxl, borderCurve: "continuous", backgroundColor: colors.bg.primary }}>
          {scanned ? (
            <FadeInItem key={`${scanned.kind}-${scanned.code}`}>
              <ScanResult scanned={scanned} products={products} onRetry={() => { void look(scanned.code); }} onSearch={search} />
            </FadeInItem>
          ) : null}
          <CartBar />
        </View>
      ) : null}
    </View>
  );
}

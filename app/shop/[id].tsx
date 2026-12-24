// Warehouse Pro — Shop Detail v2 (cold palette, Card, Badge, FadeInItem)
import { useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, router } from "expo-router";
import { notify } from "../../src/store/toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { useAuthStore } from "../../src/store/auth";
import { Typography, Spacing, Radii, soft } from "../../src/theme";
import { updateShop, uploadShopPhoto, uploadFile } from "../../src/api";
import { Card, Badge, Button, InfoRow } from "../../src/components/ui";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { SecureImage } from "../../src/components/SecureImage";
import { StaleNote } from "../../src/components/StaleNote";
import { ShopCollect } from "../../src/components/debts/ShopCollect";
import { Field, ShopFields } from "../../src/components/shop/ShopFields";
import { ShopPointField } from "../../src/components/shop/ShopPointField";
import { PressableScale, FadeInItem, ShimmerSkeleton } from "../../src/components/Animated";
import { useLeaveGuard } from "../../src/hooks/useLeaveGuard";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useShopCard } from "../../src/hooks/useShopCard";
import { useShopPoint } from "../../src/hooks/useShopPoint";
import { errorText } from "../../src/lib/error-text";
import { callPhone } from "../../src/lib/outside";
import { askPhoto } from "../../src/lib/pick-photo";
import { preparePhoto } from "../../src/lib/prepare-photo";
import { changedIn, formOf, type ShopForm } from "../../src/lib/shop-input";
import { SHOP_FIGURES } from "../../src/lib/stale-keys";
import { formatMoney } from "../../src/store/branding";
import { useT } from "../../src/i18n";
import { ShopLightPanel } from "../../src/components/ShopLight";

export default function ShopDetailScreen() {
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const user = useAuthStore(s => s.user);
  // Перенести магазин на карте и в другую территорию может офис; полевой ставит их, только пока пусто.
  const office = user?.role === "supervisor" || user?.role === "ceo" || user?.role === "operator";
  const qc = useQueryClient();
  const { shop, full, failed, error, staleAt, refetch } = useShopCard(Number(id));
  const { control } = usePullRefresh(refetch);
  // null — не правим. Править можно только полную карточку: в списке нет ни заметок, ни территории.
  const [draft, setDraft] = useState<ShopForm | null>(null);
  const place = useShopPoint();
  const editing = draft !== null && full !== null;
  const changes = editing ? { ...changedIn(formOf(full), draft), ...(place.point ? { gpsLat: place.point.gpsLat, gpsLng: place.point.gpsLng } : {}) } : {};
  const dirty = Object.keys(changes).length > 0;
  useLeaveGuard(dirty);

  const stopEditing = () => { setDraft(null); place.clear(); };
  const cancelEditing = () => {
    if (!dirty) { stopEditing(); return; }
    Alert.alert(t("Отменить правку?", "Tahrir bekor qilinsinmi?"), t("Изменённое пропадёт.", "O'zgartirilganlar yo'qoladi."), [
      { text: t("Продолжить правку", "Tahrirni davom ettirish"), style: "cancel" },
      { text: t("Отменить", "Bekor qilish"), style: "destructive", onPress: stopEditing },
    ]);
  };
  const changed = () => { for (const queryKey of SHOP_FIGURES) void qc.invalidateQueries({ queryKey }); };

  const updateMutation = useMutation({
    mutationFn: () => updateShop(Number(id), changes),
    onSuccess: () => { changed(); stopEditing(); notify.success(t("Сохранено", "Saqlandi")); },
    onError: (e: Error) => notify.error(errorText(e)),
  });
  const save = () => {
    if (!draft?.name.trim()) { notify.error(t("Введите название", "Nom kiriting")); return; }
    if (!dirty) { stopEditing(); return; }
    updateMutation.mutate();
  };

  const photoMutation = useMutation({
    // Снимок уменьшается перед отправкой: камера отдаёт полное разрешение, и
    // без этого кадр весит мегабайты.
    mutationFn: async (uri: string) => uploadShopPhoto(Number(id), await uploadFile((await preparePhoto(uri)).dataUrl, "shops")),
    onSuccess: () => { changed(); notify.success(t("Фото обновлено", "Rasm yangilandi")); },
    // Окном, а не тостом: человек уже отошёл от витрины, и снимок пропал бы молча.
    onError: (e: Error, uri) => Alert.alert(t("Фото не загрузилось", "Rasm yuklanmadi"), errorText(e), [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Повторить", "Qayta urinish"), onPress: () => photoMutation.mutate(uri) },
    ]),
  });
  const pickPhoto = () => askPhoto(t("Фото магазина", "Do'kon rasmi"), uri => photoMutation.mutate(uri));

  if (shop === undefined && !failed) return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary, padding: Spacing.base, paddingTop: insets.top + Spacing.lg, gap: Spacing.md }}>
      <ShimmerSkeleton height={200} radius={Radii.xl} />
      <ShimmerSkeleton height={60} radius={Radii.xl} />
      <ShimmerSkeleton height={200} radius={Radii.xl} />
    </View>
  );

  if (!shop) return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary, alignItems: "center", justifyContent: "center", gap: Spacing.lg, paddingHorizontal: 32 }}>
      <Feather name={failed ? "wifi-off" : "search"} size={32} color={colors.text.muted} />
      <Text style={{ color: colors.text.secondary, fontFamily: Typography.fontMedium, textAlign: "center" }}>
        {failed ? errorText(error) : t("Магазин не найден", "Do'kon topilmadi")}
      </Text>
      <PressableScale onPress={() => { if (failed) void refetch(); else router.back(); }} haptic="light">
        <View style={{ backgroundColor: colors.accent.primary, borderRadius: Radii.md, minHeight: 44, justifyContent: "center", paddingHorizontal: 20 }}>
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.sm, color: colors.brand.ink }}>{failed ? t("Повторить", "Qayta urinish") : t("Назад", "Orqaga")}</Text>
        </View>
      </PressableScale>
    </View>
  );

  // After null guard, shop is guaranteed non-null
  const hasDebt = Number(shop.debt ?? 0) > 0;

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      {/* Hero photo */}
      <TouchableOpacity activeOpacity={0.9} onPress={pickPhoto} disabled={photoMutation.isPending} style={{ height: 200 }}>
        {shop.photoUrl ? (
          <SecureImage uri={shop.photoUrl} style={{ width: "100%", height: "100%", position: "absolute" }} resizeMode="cover" />
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.brand.primary }} />
        )}
        <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.3)" }} />
        {photoMutation.isPending && <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#fff" size="large" /></View>}
        {/* Back */}
        <PressableScale onPress={() => router.back()} haptic="light" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={t("Назад", "Orqaga")}
          style={{ position: "absolute", top: insets.top + 8, left: 16, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" }}>
          <Feather name="arrow-left" size={20} color="#fff" />
        </PressableScale>
        {/* Правит любой, кто открыл: название, телефон и адрес агент видит на месте первым (решение 27.09.2026). */}
        {full && (
          <PressableScale onPress={() => { if (editing) cancelEditing(); else setDraft(formOf(full)); }} haptic="light" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="shop-edit"
            accessibilityLabel={editing ? t("Отменить правку", "Tahrirni bekor qilish") : t("Изменить", "Tahrirlash")}
            style={{ position: "absolute", top: insets.top + 8, right: 16, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" }}>
            <Feather name={editing ? "x" : "edit-2"} size={18} color="#fff" />
          </PressableScale>
        )}
        {/* Name overlay */}
        <View style={{ position: "absolute", bottom: 16, left: 16, right: 16 }}>
          <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xxl, color: "#fff" }}>{shop.name}</Text>
          {(shop.city || shop.district) && (
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2 }}>
              {[shop.city, shop.district].filter(Boolean).join(", ")}
            </Text>
          )}
        </View>
      </TouchableOpacity>

      {/* В режиме правки под полями стоят «Сохранить» и «Отмена», и первое
          касание при открытой клавиатуре по умолчанию уходит на её закрытие:
          супервайзер правит адрес, жмёт «Сохранить» — ничего не происходит,
          жмёт снова — сохраняется. Хуже того, второй промах он часто делает
          по «Отмене» рядом и теряет правку целиком. */}
      <ScrollView key={editing ? "edit" : "card"} style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.base, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" refreshControl={control}>
        {staleAt ? <StaleNote at={staleAt} /> : null}
        {/* Правят — на экране только форма: под долгом и светофором её не было видно, и карандаш «не работал». */}
        {editing ? (
          <Card style={{ padding: 16 }}>
            <ShopFields value={draft} onChange={patch => setDraft(d => d && { ...d, ...patch })} territoryLocked={!office && full.territoryId != null} />
            <Field label={t("Геолокация", "Joylashuv")}><ShopPointField place={place} saved={Boolean(full.gpsLat && full.gpsLng)} locked={!office && Boolean(full.gpsLat && full.gpsLng)} /></Field>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              <View style={{ flex: 1 }}><Button variant="secondary" size="md" fullWidth onPress={cancelEditing}>{t("Отмена", "Bekor")}</Button></View>
              <View style={{ flex: 1 }}><Button variant="primary" size="md" fullWidth loading={updateMutation.isPending} onPress={save}>{t("Сохранить", "Saqlash")}</Button></View>
            </View>
          </Card>
        ) : (
        <>
        {/* Debt banner */}
        <View style={{
          backgroundColor: hasDebt ? colors.accent.danger + "18" : colors.accent.success + "18",
          borderRadius: Radii.xl, padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
          ...(hasDebt ? soft(isDark).raisedSm : soft(isDark).inset), marginBottom: 16,
        }}>
          <View>
            <Text style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: hasDebt ? colors.accent.danger : colors.accent.success, marginBottom: 4 }}>
              {hasDebt ? t("ТЕКУЩИЙ ДОЛГ", "JORIY QARZ") : t("ЗАДОЛЖЕННОСТЬ", "QARZ")}
            </Text>
            <Text style={{ fontFamily: Typography.fontExtraBold, fontSize: Typography.size["2xl"], color: hasDebt ? colors.accent.danger : colors.accent.success }}>
              {formatMoney(shop.debt ?? 0)}
            </Text>
          </View>
          <Feather name={hasDebt ? "alert-circle" : "check-circle"} size={28} color={hasDebt ? colors.accent.danger : colors.accent.success} />
        </View>

        {user?.role === "agent" && <ShopCollect shopId={Number(id)} />}

        {/* Светофор: можно ли грузить и почему — агенту у прилавка, под долгом. */}
        {user?.role === "agent" && <ShopLightPanel shopId={Number(id)} />}

        {/* Info card */}
        <FadeInItem delay={0}>
          <Card style={{ marginBottom: 16, padding: 0, overflow: "hidden" }}>
            {shop.ownerName && <InfoRow icon="user" label={t("Владелец", "Egasi")} value={shop.ownerName} />}
            {shop.phone && <InfoRow icon="phone" label={t("Телефон", "Telefon")} value={shop.phone} onPress={() => callPhone(shop.phone!)} />}
            {shop.address && <InfoRow icon="map-pin" label={t("Адрес", "Manzil")} value={shop.address} />}
            {shop.city && <InfoRow icon="navigation" label={t("Город", "Shahar")} value={[shop.city, shop.district].filter(Boolean).join(", ")} />}
            {shop.gpsLat && shop.gpsLng && <InfoRow icon="crosshair" label={t("Геолокация", "Joylashuv")} value={`${Number(shop.gpsLat).toFixed(6)}, ${Number(shop.gpsLng).toFixed(6)}`} />}
            {shop.notes && <InfoRow icon="file-text" label={t("Заметки", "Izoh")} value={shop.notes} />}
          </Card>
        </FadeInItem>

        {/* Status */}
        <FadeInItem delay={40}>
          <Card style={{ padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.primary }}>{t("Статус", "Holat")}</Text>
            <Badge variant={shop.status === "active" ? "success" : "default"}>
              {shop.status === "active" ? t("Активен", "Faol") : t("Неактивен", "Faol emas")}
            </Badge>
          </Card>
        </FadeInItem>

        {/* Quick order button */}
        {shop.status === "active" && (
          <FadeInItem delay={60}>
            <PressableScale
              onPress={() => router.push({ pathname: "/order/new", params: { shopId: id, shopName: shop.name } })}
              haptic="medium"
              style={{ borderRadius: Radii.xl, overflow: "hidden", marginTop: 4 }}
            >
              <View style={{ backgroundColor: colors.brand.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 16, paddingHorizontal: 20, borderRadius: Radii.xl }}>
                <Feather name="shopping-cart" size={20} color={colors.brand.ink} />
                <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.base, color: colors.brand.ink }}>{t("Новый заказ", "Yangi buyurtma")}</Text>
              </View>
            </PressableScale>
          </FadeInItem>
        )}
        </>
        )}
      </ScrollView>
    </KeyboardSpace>
  );
}

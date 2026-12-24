// Отчёт мерчандайзера о визите: снимки полки, чек-лист, заметки о конкурентах.
import { useCallback, useMemo } from "react";
import { ActivityIndicator, Alert, FlatList, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getProducts } from "../../src/api";
import { FadeInItem, PressableScale } from "../../src/components/Animated";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { ErrorState } from "../../src/components/QueryState";
import { StaleNote } from "../../src/components/StaleNote";
import { ChecklistRow } from "../../src/components/plans/ChecklistRow";
import { ReportPhotos } from "../../src/components/plans/ReportPhotos";
import { Badge, Button, Card, IconCircle } from "../../src/components/ui";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useOfflineCopy } from "../../src/hooks/useOfflineCopy";
import { PHOTOS_MAX, useVisitReport } from "../../src/hooks/useVisitReport";
import { useT } from "../../src/i18n";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Radii, Spacing, Typography, safeBottomPadding, soft } from "../../src/theme";

const NOTES_MAX = 5000;

export default function MerchandiserVisitScreen() {
  const isDark = useThemeStore(s => s.isDark);
  const { planId, shopId, shopName } = useLocalSearchParams<{ planId: string; shopId: string; shopName: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const t = useT();
  const close = useCloseScreen();
  const { draft, change, loading, shoot, choose, removePhoto, send, busy } = useVisitReport({ planId: Number(planId), shopId: Number(shopId), shopName });
  const { present, prices, promos, photos, competitorNotes } = draft;

  const { data: live, isError, error, refetch, isFetching } = useQuery({ queryKey: ["products"], queryFn: () => getProducts() });
  // Без связи чек-лист собирается по каталогу, загруженному раньше: от сервера ему нужны только названия.
  const { data: products, fromCopy, savedAt } = useOfflineCopy("products", live);
  const rows = useMemo(() => (products ?? []).map(p => ({ productId: p.id, productName: p.name })), [products]);

  // Обработчики стабильны по ссылке, иначе memo на строке ничего не даст.
  const mark = useCallback((productId: number, value: boolean) => change(d => {
    const next = { ...d.present };
    if (next[productId] === value) delete next[productId]; else next[productId] = value;
    return { ...d, present: next };
  }), [change]);
  const setPrice = useCallback((productId: number, price: string) => change(d => ({ ...d, prices: { ...d.prices, [productId]: price } })), [change]);
  const setPromo = useCallback((productId: number, promo: string) => change(d => ({ ...d, promos: { ...d.promos, [productId]: promo } })), [change]);

  const total = rows.length;
  const onShelf = useMemo(() => rows.filter(r => present[r.productId] === true).length, [rows, present]);
  const checked = useMemo(() => rows.filter(r => r.productId in present).length, [rows, present]);
  // Проверено из всего, а не «есть из всего»: проверил всё и товара нет — это 100 %.
  const pct = total > 0 ? Math.round((checked / total) * 100) : 0;

  const submit = () => { void send(rows).then(done => { if (done) close(); }); };
  /*
    Подтверждение — с цифрами. Пустой отчёт проходил молча: визит закрыт, а
    пустой визит — оплаченная нерабочая смена. Без фото — отдельный вопрос с
    дорогой к камере.
  */
  const confirm = () => {
    const summary = t(`${photos.length} фото · есть ${onShelf} · нет ${checked - onShelf} · не проверено ${total - checked}`, `${photos.length} ta rasm · bor ${onShelf} · yo'q ${checked - onShelf} · tekshirilmagan ${total - checked}`);
    if (photos.length === 0) {
      Alert.alert(t("Без фото визит не будет подтверждён", "Rasmsiz tashrif tasdiqlanmaydi"), summary, [
        { text: t("Сделать фото", "Rasmga olish"), onPress: () => { void shoot(); } },
        { text: t("Отправить без фото", "Rasmsiz yuborish"), style: "destructive", onPress: submit },
        { text: t("Отмена", "Bekor"), style: "cancel" },
      ]);
      return;
    }
    Alert.alert(t("Завершить визит?", "Tashrifni yakunlaysizmi?"), summary, [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Отправить", "Yuborish"), onPress: submit },
    ]);
  };

  // Без каталога чек-лист пуст, и «Завершить визит» закрывал бы его пустым отчётом.
  if (!products) return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary, paddingTop: insets.top, justifyContent: "center" }}>
      {isError
        ? <ErrorState what={t("каталог", "katalog")} error={error} onRetry={() => { void refetch(); }} retrying={isFetching} />
        : <ActivityIndicator size="large" color={colors.accent.primary} />}
    </View>
  );

  const title = { fontFamily: Typography.fontBold, fontSize: Typography.size.md, color: colors.text.primary } as const;

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border.default }}>
        <PressableScale onPress={() => router.back()} haptic="light" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={t("Назад", "Orqaga")}>
          <View style={{ padding: 8 }}>
            <Feather name="arrow-left" size={20} color={colors.text.primary} />
          </View>
        </PressableScale>
        <View style={{ flex: 1, marginLeft: 8 }}>
          <Text style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{t("Отчёт о визите", "Tashrif hisoboti")}</Text>
          <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.secondary }}>{shopName}</Text>
        </View>
      </View>

      {/* Пока отчёт уходит, правка в него уже не попадёт — форма замирает. */}
      <View style={{ flex: 1 }} pointerEvents={busy ? "none" : "auto"}>
        {/* Список, а не .map в ScrollView: сотни товаров — это сотни полей ввода разом. */}
        <FlatList
          data={rows}
          keyExtractor={r => String(r.productId)}
          contentContainerStyle={{ padding: Spacing.base }}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={12}
          windowSize={7}
          extraData={draft}
          renderItem={({ item }) => (
            <ChecklistRow
              productId={item.productId} productName={item.productName}
              present={present[item.productId]} price={prices[item.productId] ?? ""} promoNote={promos[item.productId] ?? ""}
              onMark={mark} onPrice={setPrice} onPromo={setPromo}
            />
          )}
          ListHeaderComponent={
            <>
              {fromCopy && isError && savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}
              <FadeInItem delay={0}>
                <ReportPhotos photos={photos} loading={loading} max={PHOTOS_MAX} onShoot={() => { void shoot(); }} onChoose={() => { void choose(); }} onRemove={removePhoto} />
              </FadeInItem>
              {/* Шапка чек-листа — сами строки идут списком ниже */}
              <FadeInItem delay={40}>
                <Card style={{ padding: Spacing.lg, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <IconCircle name="check-square" size={14} variant="brand" />
                      <Text style={title}>{t("Чек-лист", "Ro'yxat")}</Text>
                    </View>
                    <Badge variant={pct === 100 ? "success" : "info"}>{t(`проверено ${checked}/${total}`, `tekshirildi ${checked}/${total}`)} · {pct}%</Badge>
                  </View>
                  <View style={{ height: 5, backgroundColor: colors.bg.elevated, borderRadius: 3, overflow: "hidden" }}>
                    <View style={{ height: "100%", borderRadius: 3, width: `${pct}%`, backgroundColor: pct === 100 ? colors.status.success : colors.accent.primary }} />
                  </View>
                </Card>
              </FadeInItem>
            </>
          }
          ListFooterComponent={
            <>
              {/* Нижняя кромка блока строк — чтобы список читался как одна карточка */}
              <View style={{ height: Spacing.lg, backgroundColor: colors.bg.card, borderBottomLeftRadius: Radii.xxl, borderBottomRightRadius: Radii.xxl, marginBottom: Spacing.md }} />
              <Card style={{ padding: Spacing.lg }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
                  <IconCircle name="message-square" size={14} variant="brand" />
                  <Text style={title}>{t("Заметки о конкурентах", "Raqobatchilar haqida izoh")}</Text>
                </View>
                <TextInput value={competitorNotes} onChangeText={notes => change(d => ({ ...d, competitorNotes: notes }))} multiline numberOfLines={4} maxLength={NOTES_MAX}
                  placeholder={t("Что видно на полках конкурентов...", "Raqobatchilar javonida nima bor...")} placeholderTextColor={colors.text.muted}
                  style={{ backgroundColor: colors.bg.elevated, borderRadius: Radii.md, ...soft(isDark).inset, paddingHorizontal: 12, paddingVertical: 10, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, color: colors.text.primary, textAlignVertical: "top", minHeight: 100 }} />
              </Card>
            </>
          }
        />
      </View>

      <View style={{ paddingHorizontal: Spacing.base, paddingBottom: safeBottomPadding(insets.bottom, 16), paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border.default }}>
        <Button variant="primary" size="lg" fullWidth icon="send" loading={busy} disabled={busy} onPress={confirm}>
          {t("Завершить визит", "Tashrifni yakunlash")}
        </Button>
      </View>
    </KeyboardSpace>
  );
}

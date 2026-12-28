/**
 * Отчёт мерчандайзера о визите: снимки полки, чек-лист, заметки о конкурентах.
 *
 * Одна страница, а не три окна: снимают и отмечают вперемешку, не отходя от
 * полки. Сам отчёт — черновик, снимки, отправка без связи — в useVisitReport.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Feather from "@expo/vector-icons/Feather";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { getProducts, type Product } from "../../src/api";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { StaleNote } from "../../src/components/StaleNote";
import { BottomBar } from "../../src/components/kit/BottomBar";
import { EmptyNote } from "../../src/components/kit/EmptyNote";
import { Group, RowsSkeleton, SectionHead } from "../../src/components/kit/Group";
import { InputField } from "../../src/components/kit/InputField";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { ProgressLine } from "../../src/components/kit/ProgressLine";
import { SearchField } from "../../src/components/kit/SearchField";
import { SCREEN_END } from "../../src/components/kit/sizes";
import { OnBackdrop } from "../../src/components/kit/tone";
import { TopBar } from "../../src/components/kit/TopBar";
import { ChecklistRow } from "../../src/components/plans/ChecklistRow";
import { ReportPhotos } from "../../src/components/plans/ReportPhotos";
import { useCloseScreen } from "../../src/hooks/useCloseScreen";
import { useOfflineCopy } from "../../src/hooks/useOfflineCopy";
import { useScrollBar } from "../../src/hooks/useScrollBar";
import { useScrollTopOnChange } from "../../src/hooks/useScrollTopOnChange";
import { useToday } from "../../src/hooks/useToday";
import { PHOTOS_MAX, useVisitReport } from "../../src/hooks/useVisitReport";
import { useT } from "../../src/i18n";
import { ask } from "../../src/lib/ask";
import { errorText } from "../../src/lib/error-text";
import { pickGoods, prepareGoods } from "../../src/lib/goods";
import { useThemeColors } from "../../src/store/theme";
import { Spacing, Typography } from "../../src/theme";

const NOTES_MAX = 5000;
/** Меньше — видно и так, поиск только занимает место. */
const SEARCH_FROM = 9;
const NONE: Product[] = [];
const productKey = (p: Product) => String(p.id);

export default function MerchandiserVisitScreen() {
  const { planId, shopId, shopName, resume } = useLocalSearchParams<{ planId: string; shopId: string; shopName: string; resume?: string }>();
  const colors = useThemeColors();
  const t = useT();
  const close = useCloseScreen();
  const { y, onScroll } = useScrollBar();
  const { draft, change, loading, shoot, choose, removePhoto, send, busy } = useVisitReport({ planId: Number(planId), shopId: Number(shopId), shopName, resume: resume !== undefined });
  const { present, prices, promos, photos, competitorNotes } = draft;

  const { data: live, isError, error, refetch, isFetching } = useQuery({ queryKey: ["products"], queryFn: () => getProducts() });
  // Без связи чек-лист собирается по каталогу, загруженному раньше: от сервера ему нужны только названия.
  const { data: known, fromCopy, savedAt } = useOfflineCopy("products", live);
  const products = known ?? NONE;

  const [search, setSearch] = useState("");
  const listRef = useRef<Animated.FlatList<Product>>(null);
  useScrollTopOnChange(listRef, [search]);
  const today = useToday();
  const goods = useMemo(() => prepareGoods(products, today), [products, today]);
  const searching = search.trim() !== "";
  // Порядок и у найденного прежний: по нему идут вдоль полки.
  const shown = useMemo(() => {
    if (!searching) return products;
    const found = new Set(pickGoods(goods, search).map(p => p.id));
    return products.filter(p => found.has(p.id));
  }, [products, goods, search, searching]);

  // Обработчики стабильны по ссылке, иначе memo на строке ничего не даст.
  const mark = useCallback((productId: number, value: boolean) => change(d => {
    const next = { ...d.present };
    if (next[productId] === value) delete next[productId]; else next[productId] = value;
    return { ...d, present: next };
  }), [change]);
  const setPrice = useCallback((productId: number, price: string) => change(d => ({ ...d, prices: { ...d.prices, [productId]: price } })), [change]);
  const setPromo = useCallback((productId: number, promo: string) => change(d => ({ ...d, promos: { ...d.promos, [productId]: promo } })), [change]);
  const lastIndex = shown.length - 1;
  const renderItem = useCallback(({ item, index }: { item: Product; index: number }) => (
    <ChecklistRow
      productId={item.id} productName={item.name} photo={item.photoUrl} first={index === 0} last={index === lastIndex}
      present={present[item.id]} price={prices[item.id] ?? ""} promoNote={promos[item.id] ?? ""}
      onMark={mark} onPrice={setPrice} onPromo={setPromo}
    />
  ), [present, prices, promos, lastIndex, mark, setPrice, setPromo]);

  const total = products.length;
  const onShelf = useMemo(() => products.filter(p => present[p.id] === true).length, [products, present]);
  const checked = useMemo(() => products.filter(p => p.id in present).length, [products, present]);

  // Уходит весь чек-лист, а не то, что осталось на экране после поиска.
  const submit = () => { void send(products.map(p => ({ productId: p.id, productName: p.name }))).then(done => { if (done) close(); }); };
  /*
    Подтверждение — с цифрами. Пустой отчёт проходил молча: визит закрыт, а
    пустой визит — оплаченная нерабочая смена. Без фото — отдельный вопрос с
    дорогой к камере.
  */
  const confirm = () => {
    const summary = t(`${photos.length} фото · есть ${onShelf} · нет ${checked - onShelf} · не проверено ${total - checked}`, `${photos.length} ta rasm · bor ${onShelf} · yo'q ${checked - onShelf} · tekshirilmagan ${total - checked}`);
    if (photos.length === 0) {
      ask(t("Без фото визит не будет подтверждён", "Rasmsiz tashrif tasdiqlanmaydi"), summary, [
        { text: t("Снять фото", "Rasmga olish"), onPress: () => { void shoot(); } },
        { text: t("Отправить без фото", "Rasmsiz yuborish"), style: "destructive", onPress: submit },
        { text: t("Отмена", "Bekor"), style: "cancel" },
      ]);
      return;
    }
    ask(t("Отправить отчёт?", "Hisobot yuborilsinmi?"), summary, [
      { text: t("Отмена", "Bekor"), style: "cancel" },
      { text: t("Отправить", "Yuborish"), onPress: submit },
    ]);
  };

  return (
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      <TopBar title={t("Отчёт о визите", "Tashrif hisoboti")} subtitle={shopName} y={y} onBack={() => router.back()}>
        {total >= SEARCH_FROM ? <SearchField testID="visit-search" value={search} onChange={setSearch} placeholder={t("Найти товар или код", "Mahsulot nomi yoki kodi")} /> : null}
      </TopBar>

      {/* Без каталога чек-лист пуст, и отправка закрывала бы визит пустым отчётом. */}
      {!known ? (
        <View style={{ padding: Spacing.lg }}>
          {isError
            ? <Group><EmptyNote icon="wifi-off" tone="amber" title={t("Не удалось загрузить каталог", "Katalogni yuklab bo'lmadi")} text={errorText(error)} action={isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void refetch(); }} /></Group>
            : <RowsSkeleton count={6} lead={44} />}
        </View>
      ) : <>
        {/* Пока отчёт уходит, правка в него уже не попадёт — форма замирает. */}
        <View collapsable={false} style={{ flex: 1 }} pointerEvents={busy ? "none" : "auto"}>
          <Animated.FlatList
            ref={listRef} testID="visit-checklist" data={shown} keyExtractor={productKey} renderItem={renderItem} extraData={draft}
            onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            initialNumToRender={12} maxToRenderPerBatch={12} windowSize={9}
            style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
            ListHeaderComponent={
              <View style={{ paddingBottom: Spacing.md }}>
                {fromCopy && isError && savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}
                {searching ? null : (
                  <View style={{ marginBottom: Spacing.xl }}>
                    <ReportPhotos photos={photos} loading={loading} max={PHOTOS_MAX} onShoot={() => { void shoot(); }} onChoose={() => { void choose(); }} onRemove={removePhoto} />
                  </View>
                )}
                <SectionHead title={t("Чек-лист", "Ro'yxat")} count={t(`проверено ${checked}/${total}`, `tekshirildi ${checked}/${total}`)} />
                {/* Проверено из всего, а не «есть из всего»: проверил всё и товара нет — это 100 %. */}
                <OnBackdrop value><ProgressLine part={total > 0 ? checked / total : 0} label={t("Проверено товаров", "Tekshirilgan mahsulotlar")} /></OnBackdrop>
              </View>
            }
            ListEmptyComponent={searching
              ? <EmptyNote icon="search" title={t("Ничего не найдено", "Hech narsa topilmadi")} text={t("Проверьте название или наберите часть кода", "Nomini tekshiring yoki kodning bir qismini kiriting")} />
              : <Group><EmptyNote compact icon="package" title={t("В каталоге пока нет товаров", "Katalogda hozircha mahsulot yo'q")} /></Group>}
            ListFooterComponent={searching ? null : (
              <View style={{ marginTop: Spacing.xl }}>
                <InputField testID="visit-notes" label={t("Заметки о конкурентах", "Raqobatchilar haqida izoh")} value={competitorNotes} onChange={notes => change(d => ({ ...d, competitorNotes: notes }))} lines={4} maxLength={NOTES_MAX}
                  placeholder={t("Что видно на полках конкурентов...", "Raqobatchilar javonida nima bor...")} />
              </View>
            )}
          />
        </View>
        <BottomBar above={photos.length === 0 && !busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
            <Feather name="alert-circle" size={16} color={colors.status.warningInk} />
            <Text testID="visit-no-photo" style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{t("Без фото визит не будет подтверждён", "Rasmsiz tashrif tasdiqlanmaydi")}</Text>
          </View>
        ) : null}>
          <MiniButton testID="visit-send" tone={photos.length === 0 ? "brand" : "solid"} grow height={52} icon="send" busy={busy} label={t("Отправить отчёт", "Hisobotni yuborish")} onPress={confirm} />
        </BottomBar>
      </>}
    </KeyboardSpace>
  );
}

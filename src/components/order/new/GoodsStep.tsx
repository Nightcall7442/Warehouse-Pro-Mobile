/** Шаг второй: что берут. Тот же список, что в каталоге, но с ценами и прошлым разом этого магазина. */
import React, { useMemo, useRef, useState } from "react";
import { Text, View, type FlatList } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Product } from "../../../api";
import { useGoodsFilter } from "../../../hooks/useGoodsFilter";
import { useHardwareBack } from "../../../hooks/useHardwareBack";
import type { NewOrder } from "../../../hooks/useNewOrder";
import { useScrollBar } from "../../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../../hooks/useScrollTopOnChange";
import { useT } from "../../../i18n";
import { errorText } from "../../../lib/error-text";
import { ALL_GOODS } from "../../../lib/goods";
import { allowCamera } from "../../../lib/pick-photo";
import { fillLikeLastTime, lastTimeMap } from "../../../lib/repeat-order";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Spacing, Typography, safeBottomPadding } from "../../../theme";
import { StaleNote } from "../../StaleNote";
import { AmountWindow } from "../../goods/AmountWindow";
import { GoodsList, GoodsSkeleton } from "../../goods/GoodsList";
import { ViewButton } from "../../goods/ViewButton";
import { EmptyNote } from "../../kit/EmptyNote";
import { MiniButton } from "../../kit/MiniButton";
import { SearchField } from "../../kit/SearchField";
import { FilterChips } from "../../kit/Segmented";
import { CART_BAR_ROOM, SCREEN_END } from "../../kit/sizes";
import { BarButton, TopBar } from "../../kit/TopBar";
import { OrderBar } from "../OrderBar";
import { ScanStrip } from "./ScanStrip";

export function GoodsStep({ order, top }: { order: NewOrder; top: boolean }) {
  const { shop, catalog: { query, products, savedAt, cardPrices }, lines, values, bump, put, hint, total } = order;
  const t = useT();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<Product>>(null);
  const { y, onScroll } = useScrollBar();
  const [typing, setTyping] = useState<Product | null>(null);
  const [scanning, setScanning] = useState(false);
  const filter = useGoodsFilter(products);
  useScrollTopOnChange(listRef, [filter.search, filter.chip]);

  const lastTime = useMemo(() => lastTimeMap(hint?.lastTime), [hint]);
  const usual = hint?.lastTime.length ?? 0;
  // Класть больше нечего — кнопки нет: нажатие, от которого ничего не меняется, путает.
  const left = useMemo(() => fillLikeLastTime(lines, hint?.lastTime, products).added > 0, [lines, hint, products]);
  const gone = hint?.skipped.map(s => s.name).join(", ");
  const floor = safeBottomPadding(insets.bottom, Spacing.md);
  const debt = Number(shop?.debt ?? 0);

  const scan = async () => {
    if (scanning) { setScanning(false); return; }
    if (await allowCamera()) setScanning(true);
  };
  // «Назад» при открытой камере закрывает её, а не уводит с шага.
  useHardwareBack(scanning && top, () => setScanning(false));
  const next = () => { setScanning(false); order.go("check"); };

  return (
    <>
      <TopBar title={shop?.name ?? ""} subtitle={debt > 0 ? t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`) : t("Новый заказ", "Yangi buyurtma")} y={y} onBack={order.back}
        right={<><ViewButton /><BarButton testID="picker-scan" icon="maximize" active={scanning} label={t("Сканировать штрих-код", "Shtrix-kodni skanerlash")} onPress={() => { void scan(); }} /></>}>
        {scanning && top
          ? <ScanStrip products={products} values={values} onAdd={p => bump(p, 1)} onClose={() => setScanning(false)} />
          : (
            <>
              <SearchField testID="picker-search" value={filter.search} onChange={filter.setSearch} placeholder={t("Название, код или штрих-код", "Nomi, kodi yoki shtrix-kodi")} />
              {filter.chips.length > 1 ? <FilterChips testID="picker-chip" items={filter.chips} value={filter.chip} home={ALL_GOODS} onChange={filter.setChip} /> : null}
            </>
          )}
      </TopBar>

      {!products ? (
        query.isError
          ? <EmptyNote icon="wifi-off" tone="red" title={t("Не удалось загрузить товары", "Tovarlarni yuklab bo'lmadi")} text={errorText(query.error)} action={query.isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void query.refetch(); }} />
          : <GoodsSkeleton />
      ) : (
        <GoodsList
          ref={listRef} tag="picker" rows={filter.rows} values={values} lastTime={lastTime} onScroll={onScroll}
          onOpen={setTyping} onBump={bump} onType={setTyping} room={floor + (lines.length ? CART_BAR_ROOM : SCREEN_END)}
          header={filter.search.trim() ? null : (
            <View style={{ gap: Spacing.sm }}>
              {savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}
              {cardPrices ? <Said testID="card-prices">{t("Цен этого магазина на телефоне нет — показаны обычные, без ступеней. Сумму пересчитаем при отправке.", "Bu do'kon narxlari telefonda yo'q — odatdagi narxlar ko'rsatilgan. Summa yuborishda qayta hisoblanadi.")}</Said> : null}
              {left ? (
                <View style={{ flexDirection: "row", paddingBottom: 2 }}>
                  <MiniButton testID="like-last-time" grow height={46} icon="rotate-ccw" label={t(`Как в прошлый раз · ${usual} поз.`, `O'tgan safargidek · ${usual} ta`)} onPress={order.likeLastTime} />
                </View>
              ) : null}
              {gone ? <Said testID="last-time-skipped">{t(`Из прошлого заказа сняты с продажи: ${gone}`, `O'tgan buyurtmadan sotuvdan olingan: ${gone}`)}</Said> : null}
            </View>
          )}
          empty={filter.narrowed
            ? <EmptyNote icon="search" title={t("Товар не найден", "Mahsulot topilmadi")} text={t("Попробуйте другое слово или категорию", "Boshqa so'z yoki turkumni sinab ko'ring")} />
            : <EmptyNote icon="package" title={t("Каталог пуст", "Katalog bo'sh")} text={t("Товары появятся, когда их заведут на складе", "Mahsulotlar omborga kiritilgach paydo bo'ladi")} />}
        />
      )}

      {lines.length > 0 ? (
        <OrderBar testID="picker-summary" actionID="picker-done" count={lines.length} total={total} action={t("Далее", "Davom etish")} onAction={next}
          style={{ position: "absolute", left: Spacing.md, right: Spacing.md, bottom: floor }} />
      ) : null}
      <AmountWindow product={typing} value={typing ? values.get(typing.id) ?? 0 : 0} lastTime={typing ? Number(lastTime.get(typing.id)?.quantity) || undefined : undefined} onSave={put} onClose={() => setTyping(null)} />
    </>
  );
}

function Said({ testID, children }: { testID: string; children: string }) {
  const colors = useThemeColors();
  return <Text testID={testID} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{children}</Text>;
}

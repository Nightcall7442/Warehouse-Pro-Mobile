/** Выбор товаров с количеством: в новом заказе и в правке уже оформленного — один и тот же список, поиск и камера. */
import React, { useRef, useState } from "react";
import type { FlatList } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Product } from "../../api";
import { useGoodsFilter } from "../../hooks/useGoodsFilter";
import { useHardwareBack } from "../../hooks/useHardwareBack";
import { useKeyboardOpen } from "../../hooks/useKeyboardOpen";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../hooks/useScrollTopOnChange";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { ALL_GOODS } from "../../lib/goods";
import { afterKeyboard } from "../../lib/keyboard";
import { allowCamera } from "../../lib/pick-photo";
import type { LastTimeHint } from "../../lib/repeat-order";
import { Spacing, safeBottomPadding } from "../../theme";
import { AmountWindow } from "../goods/AmountWindow";
import { usePlaceWords } from "../goods/goods-place";
import { GoodsList, GoodsSkeleton } from "../goods/GoodsList";
import { ViewButton } from "../goods/ViewButton";
import { EmptyNote } from "../kit/EmptyNote";
import { SearchField } from "../kit/SearchField";
import { FilterChips } from "../kit/Segmented";
import { CART_BAR_ROOM } from "../kit/sizes";
import { BarButton, TopBar } from "../kit/TopBar";
import { OrderBar } from "./OrderBar";
import { ScanStrip } from "./new/ScanStrip";

export function GoodsPicker({ title, subtitle, top, products, query, values, count, total, lastTime, header, above, action, onBack, onDone, onBump, onPut }: {
  title: string; subtitle: string;
  /** Шаг наверху: под другим шагом камера не нужна. */
  top: boolean;
  products: readonly Product[] | undefined;
  query: { isError: boolean; isFetching: boolean; error: unknown; refetch: () => Promise<unknown> };
  values: Map<number, number>;
  /** Сколько товаров набрано и на какую сумму. */
  count: number;
  /** null — сумму ещё считает сервер. */
  total: number | null;
  lastTime?: Map<number, LastTimeHint>;
  /** Над списком, пока не ищут. */
  header?: React.ReactElement;
  /** Что сейчас в header, словом: сменилось — товары под ним сдвинулись. */
  above?: string;
  /** Подпись кнопки внизу. */
  action: string;
  onBack: () => void; onDone: () => void;
  onBump: (product: Product, delta: number) => void;
  onPut: (product: Product, amount: number) => void;
}) {
  const t = useT();
  const place = usePlaceWords();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<Product>>(null);
  const { y, onScroll } = useScrollBar();
  const [typing, setTyping] = useState<Product | null>(null);
  const [scanning, setScanning] = useState(false);
  const filter = useGoodsFilter(products as Product[] | undefined);
  useScrollTopOnChange(listRef, [filter.search, filter.chip]);
  const floor = useKeyboardOpen() ? Spacing.md : safeBottomPadding(insets.bottom, Spacing.md);
  /*
    Ищут словом — ряд категорий уступает место: на телефоне пониже найденный
    товар не умещался между ним и плашкой над клавиатурой, и «В заказ» было не
    нажать. Выбранная категория остаётся на виду: из-за неё не всё и находится.
  */
  const everywhere = filter.chip === ALL_GOODS;
  const chips = filter.chips.length > 1 && !(everywhere && filter.search.trim());

  const scan = async () => {
    if (scanning) { setScanning(false); return; }
    if (await allowCamera()) setScanning(true);
  };
  // «Назад» при открытой камере закрывает её, а не уводит с шага.
  useHardwareBack(scanning && top, () => setScanning(false));

  return (
    <>
      <TopBar title={title} subtitle={subtitle} y={y} onBack={onBack}
        right={<><ViewButton /><BarButton testID="picker-scan" icon="maximize" active={scanning} label={t("Сканировать штрих-код", "Shtrix-kodni skanerlash")} onPress={() => afterKeyboard(() => { void scan(); })} /></>}>
        {scanning && top
          ? <ScanStrip products={products} values={values} onAdd={p => onBump(p, 1)} onClose={() => setScanning(false)} />
          : (
            <>
              <SearchField testID="picker-search" value={filter.search} onChange={filter.setSearch} placeholder={t("Название, код или штрих-код", "Nomi, kodi yoki shtrix-kodi")} />
              {chips ? <FilterChips testID="picker-chip" items={filter.chips} value={filter.chip} home={ALL_GOODS} onChange={filter.setChip} /> : null}
            </>
          )}
      </TopBar>

      {!products ? (
        query.isError
          ? <EmptyNote icon="wifi-off" tone="red" title={t("Не удалось загрузить товары", "Tovarlarni yuklab bo'lmadi")} text={errorText(query.error)} action={query.isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void query.refetch(); }} />
          : <GoodsSkeleton />
      ) : (
        <GoodsList
          ref={listRef} tag="picker" rows={filter.rows} asked={filter.asked} above={above} values={values} lastTime={lastTime} onScroll={onScroll}
          y={y} onOpen={setTyping} onBump={onBump} onType={setTyping} room={floor + CART_BAR_ROOM}
          header={filter.search.trim() ? null : header}
          empty={filter.narrowed
            ? <EmptyNote icon="search" title={t("Товар не найден", "Mahsulot topilmadi")} text={everywhere ? t("Попробуйте другое слово", "Boshqa so'zni sinab ko'ring") : t("Попробуйте другое слово или категорию", "Boshqa so'z yoki turkumni sinab ko'ring")} />
            : <EmptyNote icon="package" title={place.empty} text={place.emptyWhy} />}
        />
      )}

      {count > 0 ? (
        <OrderBar testID="picker-summary" actionID="picker-done" count={count} total={total} action={action} onAction={() => { setScanning(false); onDone(); }}
          style={{ position: "absolute", left: Spacing.md, right: Spacing.md, bottom: floor }} />
      ) : null}
      <AmountWindow product={typing} value={typing ? values.get(typing.id) ?? 0 : 0} lastTime={typing ? Number(lastTime?.get(typing.id)?.quantity) || undefined : undefined} onSave={onPut} onClose={() => setTyping(null)} />
    </>
  );
}

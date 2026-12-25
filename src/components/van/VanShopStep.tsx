/**
 * Шаг первый: кому продаём.
 *
 * Магазины ищет сервер: справочник агента водителю закрыт. Ближайшие первыми —
 * продают обычно тому, у чьей двери стоят.
 */
import React, { useCallback, useRef, useState } from "react";
import { Text, View, type FlatList } from "react-native";
import Animated from "react-native-reanimated";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getVanShops, type VanShop } from "../../api";
import { useDebounce } from "../../hooks/useDebounce";
import { useLocation } from "../../hooks/useLocation";
import { useScrollBar } from "../../hooks/useScrollBar";
import { useScrollTopOnChange } from "../../hooks/useScrollTopOnChange";
import { useSteady } from "../../hooks/useSteady";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { kmBetween, spotFrom, type Spot } from "../../lib/way";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography, safeBottomPadding } from "../../theme";
import { EmptyNote } from "../kit/EmptyNote";
import { RowsSkeleton } from "../kit/Group";
import { SearchField } from "../kit/SearchField";
import { TopBar } from "../kit/TopBar";
import { ShopChoice } from "../order/new/ShopChoice";

/** Больше сервер за раз не отдаёт. */
const SHOWN = 30;
/** До десятка метров: точнее место на порядок магазинов не влияет, а вопрос серверу был бы каждый раз новым. */
const rough = ({ latitude, longitude }: Spot): Spot => ({ latitude: Math.round(latitude * 1e4) / 1e4, longitude: Math.round(longitude * 1e4) / 1e4 });

export function VanShopStep({ picked, onPick, onBack }: { picked?: number; onPick: (shop: VanShop) => void; onBack: () => void }) {
  const t = useT();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<VanShop>>(null);
  const { y, onScroll } = useScrollBar();
  const [search, setSearch] = useState("");
  const wanted = useDebounce(search.trim(), 300);

  // Место находится через секунды. Тронули список раньше — порядок под пальцем уже
  // не меняем, место возьмём, когда список и так сменится: при следующей букве.
  const { location } = useLocation({ ask: false });
  const [me, setMe] = useState(() => location && rough(location));
  const [touched, setTouched] = useState(false);
  if (!me && location && !touched) setMe(rough(location));
  const type = (text: string) => { setSearch(text); setTouched(true); if (!me && location) setMe(rough(location)); };

  const query = useQuery({
    queryKey: ["van", "shops", wanted, me?.latitude, me?.longitude],
    queryFn: () => getVanShops(wanted || undefined, me ? { lat: me.latitude, lng: me.longitude } : undefined),
    retry: false, placeholderData: keepPreviousData,
  });
  const shops = query.data;
  // Прежний сервер координат не присылает: у него список по алфавиту, и «ближайшие» было бы неправдой.
  const near = me !== null && (shops?.some(s => spotFrom(s.gpsLat, s.gpsLng)) ?? false);
  useScrollTopOnChange(listRef, [wanted]);

  const still = useSteady((shops ?? []).map(s => s.id).join(), wanted);
  const pick = useCallback((shop: VanShop) => { if (still()) onPick(shop); }, [still, onPick]);
  const last = (shops?.length ?? 0) - 1;
  const renderItem = useCallback(({ item, index }: { item: VanShop; index: number }) => {
    const at = me && spotFrom(item.gpsLat, item.gpsLng);
    return <ShopChoice tag="van-shop" shop={item} km={at ? kmBetween(me, at) : null} first={index === 0} last={index === last} on={item.id === picked} onPick={pick} />;
  }, [me, last, picked, pick]);

  return (
    <>
      <TopBar title={t("Продажа с машины", "Mashinadan sotuv")} subtitle={t("Выберите магазин", "Do'konni tanlang")} y={y} onBack={onBack}>
        <SearchField testID="van-shop-search" value={search} onChange={type} placeholder={t("Название магазина или владелец", "Do'kon nomi yoki egasi")} />
      </TopBar>
      <Animated.FlatList
        ref={listRef} data={shops ?? []} keyExtractor={shop => String(shop.id)} renderItem={renderItem}
        onScroll={onScroll} scrollEventThrottle={16} onScrollBeginDrag={() => setTouched(true)} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={12}
        style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: safeBottomPadding(insets.bottom, Spacing.xl) }}
        ListEmptyComponent={
          shops ? <EmptyNote icon="search" title={t("Ничего не найдено", "Hech narsa topilmadi")} text={t("Проверьте название или наберите имя владельца", "Nomini tekshiring yoki egasining ismini yozing")} />
          : query.isError ? <EmptyNote icon="wifi-off" tone="red" title={t("Не удалось загрузить магазины", "Do'konlarni yuklab bo'lmadi")} text={errorText(query.error)} action={query.isFetching ? t("Загружаю…", "Yuklanmoqda…") : t("Повторить", "Qayta urinish")} onAction={() => { void query.refetch(); }} />
          : <View><RowsSkeleton count={7} lead={44} /></View>
        }
        ListFooterComponent={shops && shops.length >= SHOWN ? (
          <Text testID="van-shops-more" style={{ paddingTop: Spacing.md, paddingHorizontal: Spacing.xs, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.tertiary }}>
            {near ? t(`Показаны ${SHOWN} ближайших. Нужного нет — наберите название.`, `Eng yaqin ${SHOWN} tasi ko'rsatildi. Kerakligi yo'q bo'lsa, nomini yozing.`)
              : t(`Показаны первые ${SHOWN}. Нужного нет — наберите название.`, `Birinchi ${SHOWN} tasi ko'rsatildi. Kerakligi yo'q bo'lsa, nomini yozing.`)}
          </Text>
        ) : null}
      />
    </>
  );
}

/**
 * Итог дня агента: сколько наторговал, сколько заказов, сколько точек пройдено.
 *
 * Сбой связи НЕ рисуется нулём. Пустой ответ и не пришедший ответ выглядят на
 * экране одинаково — «0 сум», — и агент решает, что день пустой, хотя это
 * просто нет сети в подвале магазина.
 */
import React from "react";
import { Text } from "react-native";
import { useThemeColors } from "../../store/theme";
import { useT } from "../../i18n";
import { ShimmerSkeleton } from "../Animated";
import { Money } from "../kit/Money";
import { Plate, PlateWell } from "./Plate";
import { usePlateText } from "./plate-text";

export function DayPlate({ sum, orders, visits, failed, loading, onOrders, onVisits }: {
  sum: number;
  orders: number;
  /** Маршрут ещё не приехал или не загрузился — null. */
  visits: { done: number; all: number } | null;
  failed: boolean;
  loading: boolean;
  onOrders: () => void;
  onVisits: () => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const { small, big } = usePlateText();
  return (
    <Plate wells={<>
      <PlateWell label={t("Заказов", "Buyurtmalar")} value={failed || loading ? "—" : String(orders)} onPress={onOrders} />
      <PlateWell label={t("Визиты", "Tashriflar")} value={visits ? String(visits.done) : "—"} of={visits?.all ? t(` из ${visits.all}`, ` / ${visits.all}`) : undefined}
        share={visits && visits.all > 0 ? visits.done / visits.all : undefined} onPress={onVisits} />
    </>}>
      <Text style={small}>{t("Выручка за сегодня", "Bugungi tushum")}</Text>
      {failed ? (
        <>
          <Text style={[big, { fontSize: 32, lineHeight: 40 }]}>—</Text>
          <Text style={small}>{t("Нет связи — потяните вниз, чтобы обновить", "Aloqa yo'q — yangilash uchun pastga torting")}</Text>
        </>
      ) : loading ? (
        <ShimmerSkeleton width={180} height={30} radius={8} style={{ marginTop: 8, marginBottom: 4 }} />
      ) : (
        <>
          <Money value={sum} size={33} color={colors.hero.ink} unitColor={colors.hero.inkSoft} />
          {orders === 0 ? <Text style={small}>{t("заказов ещё нет", "hali buyurtma yo'q")}</Text> : null}
        </>
      )}
    </Plate>
  );
}

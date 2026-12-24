/** Шаг второй: что берут. Тот же список, что в каталоге, но с ценами и прошлым разом этого магазина. */
import React, { useMemo } from "react";
import { Text, View } from "react-native";
import type { NewOrder } from "../../../hooks/useNewOrder";
import { useT } from "../../../i18n";
import { fillLikeLastTime, lastTimeMap } from "../../../lib/repeat-order";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Spacing, Typography } from "../../../theme";
import { StaleNote } from "../../StaleNote";
import { MiniButton } from "../../kit/MiniButton";
import { GoodsPicker } from "../GoodsPicker";

export function GoodsStep({ order, top }: { order: NewOrder; top: boolean }) {
  const { shop, catalog: { query, products, savedAt, cardPrices }, lines, values, bump, put, hint, total } = order;
  const t = useT();
  const lastTime = useMemo(() => lastTimeMap(hint?.lastTime), [hint]);
  const usual = hint?.lastTime.length ?? 0;
  // Класть больше нечего — кнопки нет: нажатие, от которого ничего не меняется, путает.
  const left = useMemo(() => fillLikeLastTime(lines, hint?.lastTime, products).added > 0, [lines, hint, products]);
  const gone = hint?.skipped.map(s => s.name).join(", ");
  const debt = Number(shop?.debt ?? 0);
  return (
    <GoodsPicker
      title={shop?.name ?? ""} subtitle={debt > 0 ? t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`) : t("Новый заказ", "Yangi buyurtma")}
      top={top} products={products} query={query} values={values} count={lines.length} total={total} lastTime={lastTime}
      action={t("Далее", "Davom etish")} onBack={order.back} onDone={() => order.go("check")} onBump={bump} onPut={put}
      header={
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
      }
    />
  );
}

function Said({ testID, children }: { testID: string; children: string }) {
  const colors = useThemeColors();
  return <Text testID={testID} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{children}</Text>;
}

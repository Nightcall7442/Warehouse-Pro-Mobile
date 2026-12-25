/** Шаг второй: что берут. Тот же список, что в каталоге, но с ценами и прошлым разом этого магазина. */
import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import type { NewOrder } from "../../../hooks/useNewOrder";
import { useT } from "../../../i18n";
import { fillLikeLastTime, lastTimeMap } from "../../../lib/repeat-order";
import { formatMoney } from "../../../store/branding";
import { useThemeColors } from "../../../store/theme";
import { Radii, Spacing, Typography } from "../../../theme";
import { ShimmerSkeleton } from "../../Animated";
import { StaleNote } from "../../StaleNote";
import { MiniButton } from "../../kit/MiniButton";
import { GoodsPicker } from "../GoodsPicker";

/** Высота строки «Как в прошлый раз». */
const HINT = 46;

export function GoodsStep({ order, top }: { order: NewOrder; top: boolean }) {
  const { shop, catalog: { query, products, savedAt, cardPrices }, lines, values, bump, put, hint, hintComing, total } = order;
  const t = useT();
  const lastTime = useMemo(() => lastTimeMap(hint?.lastTime), [hint]);
  const usual = hint?.lastTime.length ?? 0;
  // Класть больше нечего — кнопки нет: нажатие, от которого ничего не меняется, путает.
  const fill = useMemo(() => fillLikeLastTime(lines, hint?.lastTime, products), [lines, hint, products]);
  const left = fill.added > 0;
  /*
    Место под кнопкой занято, пока подсказка едет, и не схлопывается, когда всё
    положено. Строка над списком приходила позже товаров и исчезала с последним
    из них: товары ехали под пальцем, и вместо «В заказ» открывалась карточка.
  */
  const [held, setHeld] = useState(false);
  if (!held && (hintComing || left)) setHeld(true);
  const why = !hint || left ? null
    : usual === 0 ? (hint.source ? null : t("Прошлых заказов для подсказки нет", "Maslahat uchun oldingi buyurtma yo'q"))
    : fill.missing === 0 ? t("Всё из прошлого раза уже в заказе", "O'tgan safargilarning hammasi buyurtmada")
    : fill.kept === 0 ? t("Из прошлого раза сейчас ничего нет на складе", "O'tgan safargilardan omborda hozir hech narsa yo'q")
    : t("Остального из прошлого раза нет на складе", "O'tgan safargilarning qolgani omborda yo'q");
  const gone = hint?.skipped.map(s => s.name).join(", ");
  const above = [savedAt ? "stale" : "", cardPrices ? "card" : "", held ? "slot" : "", gone ? "gone" : ""].join();
  const debt = Number(shop?.debt ?? 0);
  return (
    <GoodsPicker
      title={shop?.name ?? ""} subtitle={debt > 0 ? t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`) : t("Новый заказ", "Yangi buyurtma")}
      top={top} products={products} query={query} values={values} count={lines.length} total={total} lastTime={lastTime}
      action={t("Далее", "Davom etish")} onBack={order.back} onDone={() => order.go("check")} onBump={bump} onPut={put} above={above}
      header={
        <View style={{ gap: Spacing.sm }}>
          {savedAt ? <StaleNote at={Date.parse(savedAt)} /> : null}
          {cardPrices ? <Said testID="card-prices">{t("Цен этого магазина на телефоне нет — показаны обычные, без ступеней. Сумму пересчитаем при отправке.", "Bu do'kon narxlari telefonda yo'q — odatdagi narxlar ko'rsatilgan. Summa yuborishda qayta hisoblanadi.")}</Said> : null}
          {held ? (
            <View testID="last-time-slot" style={{ flexDirection: "row", alignItems: "center", minHeight: HINT, marginBottom: 2 }}>
              {hintComing ? <ShimmerSkeleton height={HINT} radius={Radii.md} />
              : why ? <Said testID="last-time-why">{why}</Said>
              : left ? <MiniButton testID="like-last-time" grow height={HINT} icon="rotate-ccw" label={t(`Как в прошлый раз · ${usual} поз.`, `O'tgan safargidek · ${usual} ta`)} onPress={order.likeLastTime} /> : null}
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

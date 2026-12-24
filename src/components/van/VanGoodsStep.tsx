/** Шаг второй: что берут. Список тот же, что в каталоге, но только из кузова и с ценой этого магазина. */
import React from "react";
import type { VanSaleForm } from "../../hooks/useVanSaleForm";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { GoodsPicker } from "../order/GoodsPicker";
import { StaleNote } from "../StaleNote";

export function VanGoodsStep({ sale, top }: { sale: VanSaleForm; top: boolean }) {
  const t = useT();
  const { shop, day, goods, values, lines, total, bump, put } = sale;
  const debt = Number(shop?.debt ?? 0);
  return (
    <GoodsPicker
      title={shop?.name ?? ""} subtitle={debt > 0 ? t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`) : t("Продажа с машины", "Mashinadan sotuv")}
      top={top} products={goods} query={day} values={values} count={lines.length} total={total}
      header={day.isError && goods ? <StaleNote at={day.dataUpdatedAt} /> : undefined}
      action={t("Далее", "Davom etish")} onBack={sale.back} onDone={() => sale.go("money")} onBump={bump} onPut={put}
    />
  );
}

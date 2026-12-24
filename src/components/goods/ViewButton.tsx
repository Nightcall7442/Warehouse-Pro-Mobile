/** Плитка ↔ список. */
import React from "react";
import { useT } from "../../i18n";
import { useGoodsView } from "../../store/goods-view";
import { BarButton } from "../kit/TopBar";

export function ViewButton() {
  const t = useT();
  const grid = useGoodsView(s => s.view === "tiles");
  const turn = useGoodsView(s => s.turn);
  return <BarButton testID="goods-view" icon={grid ? "list" : "grid"} label={grid ? t("Показать списком", "Ro'yxat qilib ko'rsatish") : t("Показать плиткой", "Katak qilib ko'rsatish")} onPress={turn} />;
}

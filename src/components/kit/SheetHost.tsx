/**
 * Место, где живут шторки.
 *
 * ── Почему не системное окно (Modal) ────────────────────────────────────────
 *
 * На Android Modal открывает отдельное окно поверх приложения. Клавиатура
 * сообщает о себе главному окну, а не ему, и поле внизу шторки («Другое» в
 * причине визита, количество в правке заказа) оказывалось под клавиатурой:
 * приложение рисуется от края до края, и окно само уже не поджимается
 * (react-native 0.86, ReactModalHostView + ReactRootView). К тому же на части
 * китайских оболочек второе окно мигает цветом системных панелей.
 *
 * Поэтому шторка рисуется в самом приложении, последним слоем. На iOS этой
 * беды нет, а страницы-карточки (presentation: "modal") лежат выше корня, —
 * там остаётся Modal. Нет корня (экран в тесте) — тоже Modal.
 */
import React, { useEffect, useId, useLayoutEffect } from "react";
import { View } from "react-native";
import { dropSheet, putSheet, useSheetHost } from "./sheet-store";

/** Корень: рисует открытые шторки по порядку, последняя — сверху. */
export function SheetHost() {
  const layers = useSheetHost(s => s.layers);
  useEffect(() => {
    useSheetHost.setState({ mounted: true });
    return () => useSheetHost.setState({ mounted: false, layers: [] });
  }, []);
  // Вопрос поверх окна («Закрыть без записи?»): окно под ним не читается вслух и не
  // ловит фокус, как и экран под окном. collapsable — чтобы слой не пересобирался на ходу.
  return <>{layers.map((l, i) => (
    <View key={l.id} collapsable={false} pointerEvents="box-none" importantForAccessibility={i < layers.length - 1 ? "no-hide-descendants" : "auto"}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>{l.node}</View>
  ))}</>;
}

/** Переносит содержимое в корень. Сам экран при этом ничего не рисует. */
export function SheetPortal({ children }: { children: React.ReactNode }) {
  const id = useId();
  useLayoutEffect(() => { putSheet(id, children); });
  useLayoutEffect(() => () => dropSheet(id), [id]);
  return null;
}

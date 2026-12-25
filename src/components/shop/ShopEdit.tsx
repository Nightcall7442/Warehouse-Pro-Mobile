/**
 * Правка карточки магазина — страницей поверх неё.
 *
 * Форма открывалась под фотографией и долгом, а «Сохранить» стояло в самом её
 * конце, под клавиатурой. Здесь на экране только поля, а кнопка — внизу,
 * всегда на виду.
 */
import React, { useState } from "react";
import { ScrollView } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateShop, type Shop } from "../../api";
import { useHardwareBack } from "../../hooks/useHardwareBack";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import { useShopPoint } from "../../hooks/useShopPoint";
import { useT } from "../../i18n";
import { ask } from "../../lib/ask";
import { errorText } from "../../lib/error-text";
import { haptic } from "../../lib/haptics";
import { changedIn, formOf } from "../../lib/shop-input";
import { SHOP_FIGURES } from "../../lib/stale-keys";
import { notify } from "../../store/toast";
import { Spacing } from "../../theme";
import { KeyboardSpace } from "../KeyboardSpace";
import { BottomBar } from "../kit/BottomBar";
import { MiniButton } from "../kit/MiniButton";
import { TopBar } from "../kit/TopBar";
import { ShopFields } from "./ShopFields";
import { ShopPointField } from "./ShopPointField";

export function ShopEdit({ shop, office, onClose }: {
  shop: Shop;
  /** Перенести магазин на карте и в другую территорию может офис; полевой ставит их, только пока пусто. */
  office: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  // Какой карточка была, когда её открыли: сравнение с ней оставляет в запросе
  // только своё, даже если офис за это время поправил другое поле.
  const [before] = useState(() => ({ form: formOf(shop), territory: shop.territoryId ?? null, onMap: Boolean(shop.gpsLat && shop.gpsLng) }));
  const [form, setForm] = useState(before.form);
  const place = useShopPoint();
  const changes = { ...changedIn(before.form, form), ...(place.point ? { gpsLat: place.point.gpsLat, gpsLng: place.point.gpsLng } : {}) };
  const dirty = Object.keys(changes).length > 0;
  useLeaveGuard(dirty);

  const cancel = () => {
    if (!dirty) { onClose(); return; }
    ask(t("Отменить правку?", "Tahrir bekor qilinsinmi?"), t("Изменённое пропадёт.", "O'zgartirilganlar yo'qoladi."), [
      { text: t("Продолжить правку", "Tahrirni davom ettirish"), style: "cancel" },
      { text: t("Отменить", "Bekor qilish"), style: "destructive", onPress: onClose },
    ]);
  };
  useHardwareBack(true, cancel);

  const update = useMutation({
    mutationFn: () => updateShop(shop.id, changes),
    onSuccess: () => {
      // Новое видно сразу, а не после того, как сервер отдаст карточку ещё раз.
      qc.setQueryData<Shop | null>(["shop", String(shop.id)], was => (was ? { ...was, ...changes } as Shop : was));
      for (const queryKey of SHOP_FIGURES) void qc.invalidateQueries({ queryKey });
      haptic("success");
      notify.success(t("Сохранено", "Saqlandi"));
      onClose();
    },
    onError: (e: Error) => { haptic("error"); notify.error(errorText(e)); },
  });
  const save = () => {
    if (!form.name.trim()) { notify.error(t("Введите название", "Nom kiriting")); return; }
    if (!dirty) { onClose(); return; }
    update.mutate();
  };

  return (
    <KeyboardSpace>
      <TopBar title={t("Правка магазина", "Do'konni tahrirlash")} onBack={cancel} />
      {/* Первое касание при открытой клавиатуре иначе уходит на её закрытие, и «Сохранить» жали дважды. */}
      <ScrollView testID="shop-form" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.xxl }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <ShopFields value={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} territoryLocked={!office && before.territory !== null}
          point={<ShopPointField place={place} saved={before.onMap} locked={!office && before.onMap} />} />
      </ScrollView>
      <BottomBar>
        <MiniButton testID="shop-save" tone="solid" grow height={52} busy={update.isPending} label={t("Сохранить", "Saqlash")} onPress={save} />
      </BottomBar>
    </KeyboardSpace>
  );
}

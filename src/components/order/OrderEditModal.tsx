import React, { useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { clampDiscountText } from "../../lib/discount";
import { useThemeStore } from "../../store/theme";
import { Radii, Sizes, Spacing, Typography, soft, type ThemeColors } from "../../theme";
import { Sheet } from "../kit/Sheet";
import { Button } from "../ui";
import { OrderEditRow, type EditableItem } from "./OrderEditRow";
import { OrderProductPicker, type CatalogProduct } from "./OrderProductPicker";

export interface OrderChange {
  /*
    Три действия одним списком, как их понимает сервер:
      • изменить количество — { itemId, quantity };
      • убрать позицию      — { itemId, quantity: 0 };
      • добавить товар      — { productId, quantity }.
    Цену не шлём ни для какой строки: поля цены в окне нет. Существующая
    держит свою, новой сервер назначает цену сам — по магазину и прайс-листу
    заказа — и записывает, из какого списка она взята. Присланную цену офис
    записал бы как ручную, без списка, а у агента сервер её просто выбросит.
  */
  items: Array<{ itemId?: number; productId?: number; quantity: number }>;
  /** Только изменённое: повтор прежней скидки её округлил бы. Пустая строка — «убрать». */
  details: { notes?: string; discount?: string } | null;
}

interface OrderEditModalProps {
  visible: boolean;
  /** Заметка и скидка в процентах — как в заказе сейчас. */
  notes: string;
  discount: string;
  items: Array<Pick<EditableItem, "id" | "productId" | "productName" | "productCode" | "quantity" | "unitPrice" | "unit">>;
  saving: boolean;
  /** Каталог для добавления товара; undefined — ещё грузится. */
  catalog?: CatalogProduct[];
  catalogFailed?: boolean;
  /** Экран узнаёт, что каталог понадобился, и грузит его; ещё раз — после отказа. */
  onNeedCatalog?: () => void;
  onSave: (change: OrderChange) => void;
  /** Вкладка «Детали» (заметки, скидка) идёт в order.update — на сервере только офис. Агенту её не показываем. */
  canEditDetails?: boolean;
  onClose: () => void;
  colors: ThemeColors;
}

export function OrderEditModal({
  visible, notes, discount, items, saving, catalog, catalogFailed, onNeedCatalog, onSave, onClose, colors, canEditDetails = true,
}: OrderEditModalProps) {
  const isDark = useThemeStore(s => s.isDark);
  const t = useT();
  const [editItems, setEditItems] = useState<EditableItem[]>([]);
  const [note, setNote] = useState("");
  const [percent, setPercent] = useState("");
  const [activeTab, setActiveTab] = useState<"items" | "details">("items");
  /*
    Каталог приходит СВЕРХУ, а не тянется здесь: окно открывают ради количества
    гораздо чаще, чем ради нового товара, а позиций у организации сотни.
  */
  const [picking, setPicking] = useState(false);

  // Окно заполняется ОДИН раз — при открытии.
  //
  // Раньше в зависимостях стоял items, а родитель собирает этот массив заново
  // на каждом рендере (.map() прямо в разметке). Значит эффект срабатывал на
  // любое изменение состояния родителя — в том числе на каждую букву в поле
  // «Заметки», — и молча возвращал количества к исходным.
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) {
      setEditItems(items.map(item => ({ ...item, newQuantity: item.quantity, qtyText: String(item.quantity) })));
      setNote(notes);
      setPercent(discount);
      setActiveTab("items");
      setPicking(false);
    }
    wasVisible.current = visible;
  }, [visible, items, notes, discount]);

  const change = (idx: number, next: (it: EditableItem) => EditableItem) => setEditItems(prev => prev.map((it, i) => (i === idx ? next(it) : it)));

  /**
   * Набор количества.
   *
   * Здесь стоял parseInt, и любая правка заказа молча округляла дробное
   * количество вниз: 12.5 кг превращались в 12. Запятая приводится к точке: на
   * телефоне с русской раскладкой цифровая клавиатура даёт именно её.
   */
  const type = (idx: number, qty: string) => {
    const text = qty.replace(",", ".");
    const num = Number(text);
    change(idx, it => ({ ...it, qtyText: text, newQuantity: Number.isFinite(num) && num >= 0 ? num : it.newQuantity }));
  };

  /** Шаг кнопками. Дробную часть сохраняет: 12.5 → 13.5; до сотых — как хранит база. */
  const step = (idx: number, delta: number) => change(idx, it => {
    const next = Math.max(0, Math.round((it.newQuantity + delta) * 100) / 100);
    return { ...it, newQuantity: next, qtyText: String(next) };
  });

  function addProduct(p: CatalogProduct) {
    setPicking(false);
    /*
      Тот же товар второй строкой сервер отвергает: резерв по заказу собирается
      одним UPDATE с `CASE WHEN product_id = ...`, и MySQL берёт первый
      совпавший — вторая строка молча не резервировалась бы. Вместо отказа
      после сохранения просто увеличиваем количество той, что уже есть.
    */
    const at = editItems.findIndex(it => it.productId === p.id);
    if (at >= 0) { step(at, 1); return; }
    setEditItems(prev => [...prev, {
      // Отрицательный ключ: настоящего идентификатора позиции ещё нет, а
      // столкнуться с существующим нельзя.
      id: -(prev.length + 1), productId: p.id, productName: p.name, productCode: p.code, unit: p.unit,
      unitPrice: Number(p.unitPrice ?? 0), tiers: p.tiers, quantity: 0, isNew: true, newQuantity: 1, qtyText: "1",
    }]);
  }

  const changedItems = editItems
    .filter(it => (it.isNew ? it.newQuantity > 0 : it.newQuantity !== it.quantity))
    .map(it => (it.isNew ? { productId: it.productId, quantity: it.newQuantity } : { itemId: it.id, quantity: it.newQuantity }));
  const details = {
    ...(note.trim() !== notes.trim() ? { notes: note.trim() } : {}),
    // Стёрли проценты — скидку убрали. Пустое сервер прочёл бы как «не трогали».
    ...(Number(percent || 0) !== Number(discount || 0) ? { discount: percent || "0" } : {}),
  };
  const changedDetails = canEditDetails && Object.keys(details).length > 0;
  const changed = changedItems.length > 0 || changedDetails;

  function save() {
    /*
      В заказе должна остаться хотя бы одна позиция — это же правило стоит и на
      сервере. Сказать здесь дешевле, чем получить отказ после сохранения.
    */
    if (editItems.every(it => it.newQuantity <= 0)) {
      Alert.alert(t("Пустой заказ", "Bo'sh buyurtma"), t("В заказе должна остаться хотя бы одна позиция. Если заказ не нужен — отмените его целиком.", "Buyurtmada kamida bitta pozitsiya qolishi kerak. Buyurtma kerak bo'lmasa — uni butunlay bekor qiling."));
      return;
    }
    onSave({ items: changedItems, details: changedDetails ? details : null });
  }

  /** Крестик, «назад», нажатие мимо и бросок вниз: ни один не теряет набранное без вопроса. */
  function requestClose() {
    if (picking) { setPicking(false); return; }
    if (saving) return;
    if (!changed) { onClose(); return; }
    Alert.alert(
      t("Закрыть без сохранения?", "Saqlamasdan yopasizmi?"),
      t("Изменения в заказе пропадут.", "Buyurtmadagi o'zgarishlar yo'qoladi."),
      [
        { text: t("Остаться", "Qolish"), style: "cancel" },
        { text: t("Закрыть", "Yopish"), style: "destructive", onPress: onClose },
      ],
    );
  }

  const tab = (key: "items" | "details", label: string) => {
    const on = activeTab === key;
    return (
      <TouchableOpacity onPress={() => setActiveTab(key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
        style={{ flex: 1, paddingVertical: 10, borderRadius: Radii.sm, alignItems: "center", backgroundColor: on ? colors.accent.primary : "transparent" }}>
        <Text style={{ fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold, color: on ? colors.brand.ink : colors.text.tertiary }}>{label}</Text>
      </TouchableOpacity>
    );
  };
  const label = { color: colors.text.tertiary, fontSize: Typography.size.sm, marginBottom: 6 };
  const field = { backgroundColor: colors.bg.card, borderRadius: Radii.md, ...soft(isDark).inset, padding: Spacing.base, color: colors.text.primary, fontSize: Typography.size.base };

  return (
    <Sheet
      visible={visible} onClose={requestClose} locked={picking || changed || saving} tall={picking} scroll={!picking}
      title={picking ? t("Какой товар добавить", "Qaysi mahsulot qo'shilsin") : t("Редактировать заказ", "Buyurtmani tahrirlash")}
      footer={picking ? null : <Button variant="primary" fullWidth loading={saving} disabled={!changed} onPress={save} testID="order-edit-save">{t("Сохранить", "Saqlash")}</Button>}
    >
      {picking ? (
        <OrderProductPicker catalog={catalog} failed={catalogFailed} onRetry={onNeedCatalog} onPick={addProduct} colors={colors} />
      ) : (
        <View style={{ gap: Spacing.lg }}>
          {canEditDetails && (
            <View style={{ flexDirection: "row", backgroundColor: colors.bg.card, borderRadius: Radii.md, padding: 3 }}>
              {tab("items", t("Товары", "Mahsulotlar"))}
              {tab("details", t("Детали", "Tafsilotlar"))}
            </View>
          )}
          {activeTab === "items" ? (
            <View style={{ gap: 12 }}>
              {editItems.map((item, idx) => (
                <OrderEditRow
                  key={item.id} item={item} colors={colors}
                  onType={text => type(idx, text)} onStep={delta => step(idx, delta)}
                  // Убрать позицию — это количество ноль, а не «не прислать её»:
                  // неназванные строки сервер оставляет как есть.
                  onRemove={() => change(idx, it => ({ ...it, newQuantity: 0, qtyText: "0" }))}
                  onRestore={() => change(idx, it => ({ ...it, newQuantity: it.quantity, qtyText: String(it.quantity) }))}
                />
              ))}
              <TouchableOpacity
                onPress={() => { setPicking(true); onNeedCatalog?.(); }} accessibilityRole="button"
                style={{
                  flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
                  backgroundColor: colors.bg.card, borderRadius: Radii.md, ...soft(isDark).raisedSm, minHeight: Sizes.touchTarget, padding: 12,
                }}
              >
                <Feather name="plus" size={16} color={colors.text.secondary} />
                <Text style={{ color: colors.text.secondary, fontSize: Typography.size.sm, fontFamily: Typography.fontSemibold }}>{t("Добавить товар", "Mahsulot qo'shish")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ gap: 16 }}>
              <View>
                <Text style={label}>{t("Заметки", "Izohlar")}</Text>
                <TextInput value={note} onChangeText={setNote} multiline maxLength={500} testID="order-edit-note"
                  placeholder={t("Заметки к заказу...", "Buyurtmaga izoh...")} placeholderTextColor={colors.text.muted}
                  style={{ ...field, minHeight: 76, textAlignVertical: "top" }} />
              </View>
              <View>
                <Text style={label}>{t("Скидка (%)", "Chegirma (%)")}</Text>
                <TextInput value={percent} onChangeText={v => setPercent(clampDiscountText(v))} keyboardType="decimal-pad" testID="order-edit-discount"
                  placeholder="0" placeholderTextColor={colors.text.muted} style={field} />
              </View>
            </View>
          )}
        </View>
      )}
    </Sheet>
  );
}

import React from "react";
import { Text, TextInput, TouchableOpacity, View, type TextInputProps } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getTerritories } from "../../api";
import { SHOP_LIMITS, type ShopForm, type ShopText } from "../../lib/shop-input";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Typography, soft } from "../../theme";
import { useT } from "../../i18n";

export function Field({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  const colors = useThemeColors();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontFamily: Typography.fontMedium, fontSize: 12, color: colors.text.secondary, marginBottom: 6 }}>{label}</Text>
      {children}
      {note ? <Text style={{ marginTop: 6, fontFamily: Typography.fontRegular, fontSize: 12, color: colors.text.secondary }}>{note}</Text> : null}
    </View>
  );
}

/** Поля магазина — одни и те же, когда его заводят и когда правят. */
export function ShopFields({ value, onChange, territoryLocked }: {
  value: ShopForm;
  onChange: (patch: Partial<ShopForm>) => void;
  /** Магазин уже в чьей-то территории: переложить его может только офис. */
  territoryLocked?: boolean;
}) {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: getTerritories });
  const input = (key: ShopText, placeholder: string, more?: TextInputProps) => (
    <TextInput {...more} testID={`shop-${key}`} value={value[key]} onChangeText={v => onChange({ [key]: v })} maxLength={SHOP_LIMITS[key]}
      placeholder={placeholder} placeholderTextColor={colors.text.tertiary}
      style={[{ backgroundColor: colors.bg.input, ...soft(isDark).inset, borderRadius: Radii.md, padding: 12, fontFamily: Typography.fontRegular, fontSize: Typography.size.base, color: colors.text.primary }, more?.multiline ? { minHeight: 80, textAlignVertical: "top" } : null]} />
  );
  const chip = (id: number | null, name: string, color?: string | null) => {
    const on = value.territoryId === id;
    return (
      <TouchableOpacity key={id ?? "none"} onPress={() => onChange({ territoryId: id })} accessibilityRole="radio" aria-checked={on}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: Radii.md, ...(on ? soft(isDark).raisedSm : soft(isDark).inset), backgroundColor: on ? colors.brand.primaryDim : colors.bg.input }}>
        {id === null ? null : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color || colors.accent.primary }} />}
        <Text style={{ fontFamily: Typography.fontMedium, fontSize: 13, color: on ? colors.accent.primary : colors.text.secondary }}>{name}</Text>
      </TouchableOpacity>
    );
  };
  return (
    <>
      <Field label={t("Название магазина *", "Do'kon nomi *")}>{input("name", t("Продукты 24", "Oziq-ovqat 24"))}</Field>
      <Field label={t("Владелец", "Egasi")}>{input("ownerName", t("Имя владельца", "Egasining ismi"))}</Field>
      <Field label={t("Телефон", "Telefon")}>{input("phone", "+998901234567", { keyboardType: "phone-pad" })}</Field>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label={t("Город", "Shahar")}>{input("city", t("Ургенч", "Urganch"))}</Field></View>
        <View style={{ flex: 1 }}><Field label={t("Район", "Tuman")}>{input("district", t("Центр", "Markaz"))}</Field></View>
      </View>
      <Field label={t("Адрес", "Manzil")}>{input("address", t("ул. Ал-Хорезми, 12", "Al-Xorazmiy ko'chasi, 12"))}</Field>
      {territoryLocked ? (
        <Field label={t("Территория", "Territoriya")} note={t("Перенести магазин в другую территорию может офис", "Do'konni boshqa hududga ofis ko'chira oladi")}>
          <Text style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.primary }}>{territories.find(x => x.id === value.territoryId)?.name ?? "—"}</Text>
        </Field>
      ) : territories.length > 0 ? (
        <Field label={t("Территория", "Territoriya")}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {chip(null, t("Без территории", "Territoriyasiz"))}
            {territories.map(x => chip(x.id, x.name, x.color))}
          </View>
        </Field>
      ) : null}
      <Field label={t("Заметки", "Izoh")}>{input("notes", t("Дополнительная информация…", "Qo'shimcha ma'lumot…"), { multiline: true })}</Field>
    </>
  );
}

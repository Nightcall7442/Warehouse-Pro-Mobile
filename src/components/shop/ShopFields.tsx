import React, { useRef } from "react";
import { View, type TextInput } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getTerritories } from "../../api";
import { SHOP_LIMITS, type ShopForm, type ShopText } from "../../lib/shop-input";
import { Spacing } from "../../theme";
import { useT } from "../../i18n";
import { ChoiceField } from "../kit/ChoiceField";
import { SectionHead } from "../kit/Group";
import { InputField } from "../kit/InputField";

const NONE = "none";
/** По этому порядку ведёт «Далее» на клавиатуре. */
const ORDER: readonly ShopText[] = ["name", "ownerName", "phone", "city", "district", "address"];

/** Поля магазина — одни и те же, когда его заводят и когда правят. */
export function ShopFields({ value, onChange, territoryLocked, point, nameHint }: {
  value: ShopForm;
  onChange: (patch: Partial<ShopForm>) => void;
  /** Магазин уже в чьей-то территории: переложить его может только офис. */
  territoryLocked?: boolean;
  /** Место на карте — рядом с адресом. */
  point: React.ReactNode;
  nameHint?: string | null;
}) {
  const t = useT();
  const { data: territories = [] } = useQuery({ queryKey: ["territories"], queryFn: getTerritories });
  const refs = useRef<Partial<Record<ShopText, TextInput | null>>>({});
  const next = (key: ShopText) => { refs.current[ORDER[ORDER.indexOf(key) + 1]]?.focus(); };
  const text = (key: ShopText) => ({
    testID: `shop-${key}`, value: value[key], onChange: (v: string) => onChange({ [key]: v }), maxLength: SHOP_LIMITS[key], words: true,
  });

  return (
    <View style={{ gap: Spacing.base }}>
      <InputField {...text("name")} label={t("Название магазина", "Do'kon nomi")} placeholder={t("Продукты 24", "Oziq-ovqat 24")} hint={nameHint} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => next("name")} />
      <InputField {...text("ownerName")} label={t("Владелец", "Egasi")} placeholder={t("Имя владельца", "Egasining ismi")} autoCapitalize="words" inputRef={el => { refs.current.ownerName = el; }} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => next("ownerName")} />
      <InputField {...text("phone")} label={t("Телефон", "Telefon")} placeholder="+998901234567" keyboardType="phone-pad" inputRef={el => { refs.current.phone = el; }} />

      <SectionHead title={t("Где находится", "Qayerda joylashgan")} style={{ marginTop: Spacing.sm, marginBottom: -Spacing.xs, paddingHorizontal: 0 }} />
      <View style={{ flexDirection: "row", gap: Spacing.md }}>
        <View style={{ flex: 1 }}><InputField {...text("city")} label={t("Город", "Shahar")} placeholder={t("Ургенч", "Urganch")} inputRef={el => { refs.current.city = el; }} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => next("city")} /></View>
        <View style={{ flex: 1 }}><InputField {...text("district")} label={t("Район", "Tuman")} placeholder={t("Центр", "Markaz")} inputRef={el => { refs.current.district = el; }} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => next("district")} /></View>
      </View>
      <InputField {...text("address")} label={t("Адрес", "Manzil")} placeholder={t("ул. Ал-Хорезми, 12", "Al-Xorazmiy ko'chasi, 12")} inputRef={el => { refs.current.address = el; }} returnKeyType="done" />
      {point}
      {territoryLocked || territories.length > 0 ? (
        <ChoiceField testID="shop-territory" label={t("Территория", "Hudud")} locked={territoryLocked}
          items={[{ key: NONE, label: t("Без территории", "Hududsiz") }, ...territories.map(x => ({ key: String(x.id), label: x.name, color: x.color }))]}
          value={value.territoryId === null ? NONE : String(value.territoryId)} onChange={key => onChange({ territoryId: key === NONE ? null : Number(key) })}
          hint={territoryLocked ? t("Перенести магазин в другую территорию может офис", "Do'konni boshqa hududga ofis ko'chira oladi") : null} />
      ) : null}

      <InputField {...text("notes")} label={t("Заметки", "Izoh")} placeholder={t("Вход со двора, часы приёма товара…", "Hovlidan kirish, tovar qabul qilish vaqti…")} lines={3} />
    </View>
  );
}

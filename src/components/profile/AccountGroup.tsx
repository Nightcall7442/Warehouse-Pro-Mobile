/** Имя, почта и пароль. Правка — в окне снизу: строка на месте, список не разъезжается под клавиатурой. */
import React, { useState } from "react";
import { View } from "react-native";
import { useT } from "../../i18n";
import { useAuthStore } from "../../store/auth";
import { useThemeColors } from "../../store/theme";
import { Group, IconTile, Row, SectionHead } from "../kit/Group";
import { NameWindow } from "./NameWindow";
import { PasswordWindow } from "./PasswordWindow";

export function AccountGroup() {
  const t = useT();
  const colors = useThemeColors();
  const user = useAuthStore(s => s.user);
  const [open, setOpen] = useState<"name" | "password" | null>(null);
  // Каждое открытие — чистое окно: набранный и брошенный пароль не ждёт в нём следующего раза.
  const [round, setRound] = useState(0);
  const show = (what: "name" | "password") => { setRound(n => n + 1); setOpen(what); };
  const close = () => setOpen(null);
  // Значение под подписью, а не справа: длинной почте рядом с ней места нет.
  const under = (text: string) => ({ text, color: colors.text.secondary, lines: 2 });
  if (!user) return null;
  return (
    <View>
      <SectionHead title={t("Аккаунт", "Hisob")} />
      <Group testID="profile-account">
        <Row testID="profile-name" lead={<IconTile icon="user" tone="indigo" size={36} />} title={t("Имя", "Ism")} note={under(user.name)} chevron onPress={() => show("name")} />
        <Row testID="profile-email" lead={<IconTile icon="mail" tone="teal" size={36} />} title="Email" note={under(user.email ?? "—")} />
        <Row testID="profile-password" lead={<IconTile icon="key" tone="orange" size={36} />} title={t("Пароль", "Parol")} note={under(t("Сменить пароль входа", "Kirish parolini almashtirish"))} chevron onPress={() => show("password")} />
      </Group>
      <NameWindow key={`name-${round}`} visible={open === "name"} onClose={close} />
      <PasswordWindow key={`password-${round}`} visible={open === "password"} onClose={close} />
    </View>
  );
}

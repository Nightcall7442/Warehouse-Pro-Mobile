/**
 * Окно «Сменить пароль».
 *
 * Что не так, сказано под тем полем, где это исправляют: раньше об этом
 * говорила плашка сверху, а поля под клавиатурой оставались прежними.
 */
import React, { useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { changePassword } from "../../api";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { notify } from "../../store/toast";
import { Spacing } from "../../theme";
import { InputField } from "../kit/InputField";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";

/** Короче сервер не принимает. */
const SHORTEST = 8;

export function PasswordWindow({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const nextRef = useRef<TextInput>(null);
  const againRef = useRef<TextInput>(null);
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  // Пока человек набирает, его не перебивают: замечания — после «Изменить».
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () => changePassword({ currentPassword: now, newPassword: next }),
    onSuccess: () => { onClose(); notify.success(t("Пароль изменён", "Parol o'zgartirildi")); },
  });
  const short = next.length < SHORTEST;
  const differ = again !== next;
  const submit = () => {
    setTried(true);
    if (!now || short || differ || save.isPending) return;
    save.mutate();
  };
  // Поправил поле — прежний отказ сервера к нему уже не относится.
  const edit = (set: (v: string) => void) => (v: string) => { set(v); if (save.isError) save.reset(); };
  const refused = save.error ? errorText(save.error) : null;
  return (
    <Sheet testID="password-window" visible={visible} onClose={() => { if (!save.isPending) onClose(); }} locked={save.isPending} title={t("Новый пароль", "Yangi parol")}
      footer={<MiniButton testID="password-save" height={50} tone="solid" label={t("Изменить пароль", "Parolni o'zgartirish")} disabled={!now || !next} busy={save.isPending} onPress={submit} />}>
      <View style={{ gap: Spacing.lg }}>
        {/* Отказывает сервер почти всегда из-за прежнего пароля — и слова об этом стоят под ним. */}
        <InputField testID="password-now" label={t("Текущий пароль", "Joriy parol")} secret words value={now} onChange={edit(setNow)} autoFocus autoCapitalize="none" autoCorrect={false} autoComplete="current-password"
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => nextRef.current?.focus()} error={refused} />
        <InputField testID="password-next" label={t("Новый пароль", "Yangi parol")} secret words value={next} onChange={edit(setNext)} inputRef={nextRef} autoCapitalize="none" autoCorrect={false} autoComplete="new-password"
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => againRef.current?.focus()}
          error={tried && short ? t("Коротко: нужно не меньше 8 символов", "Qisqa: kamida 8 ta belgi kerak") : null} hint={t("Не короче 8 символов", "Kamida 8 ta belgi")} />
        <InputField testID="password-again" label={t("Новый пароль ещё раз", "Yangi parol yana bir marta")} secret words value={again} onChange={edit(setAgain)} inputRef={againRef} autoCapitalize="none" autoCorrect={false} autoComplete="new-password"
          returnKeyType="done" onSubmitEditing={submit} error={tried && !short && differ ? t("Пароли не совпадают", "Parollar mos emas") : null} />
      </View>
    </Sheet>
  );
}

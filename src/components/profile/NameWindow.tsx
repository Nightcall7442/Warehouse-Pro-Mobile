/** Окно «Имя»: так человека видят в заказах, в команде и на карте. */
import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { updateProfile } from "../../api";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { useAuthStore } from "../../store/auth";
import { notify } from "../../store/toast";
import { InputField } from "../kit/InputField";
import { MiniButton } from "../kit/MiniButton";
import { Sheet } from "../kit/Sheet";

/** Короче сервер не принимает. */
const SHORTEST = 2;

export function NameWindow({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const was = useAuthStore(s => s.user?.name) ?? "";
  const updateUser = useAuthStore(s => s.updateUser);
  const [name, setName] = useState(was);
  const next = name.trim();
  const save = useMutation({
    mutationFn: () => updateProfile({ name: next }),
    onSuccess: () => { updateUser({ name: next }); onClose(); notify.success(t("Имя сохранено", "Ism saqlandi")); },
  });
  const ready = next.length >= SHORTEST && next !== was;
  return (
    <Sheet testID="name-window" visible={visible} onClose={() => { if (!save.isPending) onClose(); }} locked={save.isPending} title={t("Имя", "Ism")}
      footer={<MiniButton testID="name-save" height={50} tone="solid" label={t("Сохранить", "Saqlash")} disabled={!ready} busy={save.isPending} onPress={() => save.mutate()} />}>
      <InputField testID="name-field" label={t("Имя и фамилия", "Ism va familiya")} words value={name} onChange={setName} placeholder={t("Как вас зовут", "Ismingiz")} autoFocus autoCapitalize="words" maxLength={100}
        returnKeyType="done" onSubmitEditing={() => { if (ready && !save.isPending) save.mutate(); }}
        error={save.error ? errorText(save.error) : null} hint={t("Так вас видят в заказах и в команде", "Buyurtmalarda va jamoada shunday ko'rinasiz")} />
    </Sheet>
  );
}

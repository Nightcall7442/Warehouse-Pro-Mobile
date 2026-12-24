/**
 * Кто вошёл: лицо, имя, кем работает и где — как на пропуске.
 *
 * Роль стояла цветной биркой у левого края под именем по центру, почта — и под
 * именем, и строкой ниже, а организация — мелкими буквами в самом низу.
 */
import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as ImagePicker from "expo-image-picker";
import { useMutation } from "@tanstack/react-query";
import { updateProfile, uploadFile } from "../../api";
import { useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { preparePhoto } from "../../lib/prepare-photo";
import { roleMetaFor } from "../../lib/roles";
import { useAuthStore } from "../../store/auth";
import { useBrandingStore } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { notify } from "../../store/toast";
import { Radii, Spacing, Typography } from "../../theme";
import { PressableScale } from "../Animated";
import { PersonFace } from "../director/PersonFace";
import { Group } from "../kit/Group";
import { SecureImage } from "../SecureImage";

const FACE = 72;

export function PersonCard() {
  const t = useT();
  const colors = useThemeColors();
  const user = useAuthStore(s => s.user);
  const updateUser = useAuthStore(s => s.updateUser);
  const branding = useBrandingStore(s => s.branding);
  // Бренд ещё не приехал — название организации знает и сам вход.
  const org = useBrandingStore(s => s.loaded) ? branding.companyName : user?.tenant?.name ?? branding.companyName;

  // Снимок сначала уходит в S3: локальный путь file:///… в users показывался
  // только на этом телефоне и ломался у всех остальных, включая офис.
  const face = useMutation({
    mutationFn: async (uri: string) => {
      const { dataUrl } = await preparePhoto(uri);
      const url = await uploadFile(dataUrl, "avatars");
      await updateProfile({ avatar: url });
      return url;
    },
    onSuccess: url => { updateUser({ avatar: url }); notify.success(t("Фото обновлено", "Rasm yangilandi")); },
    onError: e => notify.error(errorText(e)),
  });
  const pick = async () => {
    // Разрешения выбор снимка не требует, а отказ в нём закрывал эту кнопку навсегда.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
    const uri = result.assets?.[0]?.uri;
    if (!result.canceled && uri) face.mutate(uri);
  };

  if (!user) return null;
  return (
    <Group testID="profile-person">
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.lg, padding: Spacing.lg }}>
        <PressableScale testID="profile-face" onPress={() => { void pick(); }} disabled={face.isPending} accessibilityLabel={t("Сменить фото", "Rasmni almashtirish")}>
          <PersonFace id={user.id} name={user.name} photo={user.avatar} size={FACE} />
          {face.isPending ? (
            <View style={{ position: "absolute", top: 0, left: 0, width: FACE, height: FACE, borderRadius: FACE * 0.3, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.overlayDark }}>
              <ActivityIndicator color="#ffffff" />
            </View>
          ) : null}
          <View style={{ position: "absolute", right: -6, bottom: -6, width: 30, height: 30, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg.card }}>
            <View style={{ width: 25, height: 25, borderRadius: Radii.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand.primary }}>
              <Feather name="camera" size={13} color={colors.brand.ink} />
            </View>
          </View>
        </PressableScale>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text accessibilityRole="header" numberOfLines={4} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.xl, lineHeight: 26, color: colors.text.primary }}>{user.name}</Text>
          <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.md, lineHeight: 21, color: colors.text.secondary }}>{roleMetaFor(t)[user.role]?.label ?? user.role}</Text>
        </View>
      </View>
      <View testID="profile-org" style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 48, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm }}>
        {branding.logoUrl ? (
          // Плашка белая в обеих темах: знак организации может быть тёмным.
          <View style={{ width: 30, height: 30, borderRadius: Radii.sm, borderCurve: "continuous", alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: "#ffffff" }}>
            <SecureImage uri={branding.logoUrl} style={{ width: 26, height: 26 }} resizeMode="contain" />
          </View>
        ) : <Feather name="briefcase" size={17} color={colors.text.tertiary} />}
        <Text numberOfLines={2} style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{org}</Text>
      </View>
    </Group>
  );
}

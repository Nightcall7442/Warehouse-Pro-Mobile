/**
 * Вход: почта с паролем, а дальше — только если сервер спросит — организация и код.
 *
 * Каждый вопрос — своя страница. Раньше всё стояло в одной карточке: код и
 * список организаций вставали между паролем и кнопкой, и кнопка уезжала под
 * клавиатуру.
 */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, View, type TextInput } from "react-native";
import Animated from "react-native-reanimated";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TenantChoiceRequired, TotpCodeRequired } from "../../src/api";
import { PressableScale } from "../../src/components/Animated";
import { Group, Row } from "../../src/components/kit/Group";
import { InputField } from "../../src/components/kit/InputField";
import { MiniButton } from "../../src/components/kit/MiniButton";
import { ShopAvatar } from "../../src/components/kit/ShopAvatar";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { LoginHead } from "../../src/components/login/LoginHead";
import { useBiometricAuth } from "../../src/hooks/useBiometricAuth";
import { useHardwareBack } from "../../src/hooks/useHardwareBack";
import { useStepMotion } from "../../src/hooks/useStepMotion";
import { useToday } from "../../src/hooks/useToday";
import { useT } from "../../src/i18n";
import { luminance } from "../../src/lib/contrast";
import { errorText } from "../../src/lib/error-text";
import { afterKeyboard } from "../../src/lib/keyboard";
import { sessionKey } from "../../src/lib/session";
import { useAuthStore } from "../../src/store/auth";
import { useBrandingStore } from "../../src/store/branding";
import { useThemeColors, useThemeStore } from "../../src/store/theme";
import { Radii, Spacing, Typography, soft } from "../../src/theme";

type Step = "start" | "org" | "code";
/** Ниже этого поля, отказ и кнопка под полной шапкой уже не помещаются. */
const TIGHT = 520;

export default function LoginScreen() {
  const t = useT();
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const insets = useSafeAreaInsets();
  const today = useToday();
  const company = useBrandingStore(s => s.branding.companyName);
  const { login, loginWithBiometric, ended } = useAuthStore();
  const [{ at: step, dir }, setStep] = useState<{ at: Step; dir: -1 | 0 | 1 }>({ at: "start", dir: 0 });
  const motion = useStepMotion(dir);
  /** Высота без клавиатуры и с ней: по ней шапка и ужимается. */
  const [height, setHeight] = useState(TIGHT);
  const tight = height < TIGHT;

  const [email, setEmail] = useState(() => useAuthStore.getState().ended?.email ?? "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const codeRef = useRef<TextInput>(null);
  const [error, setError] = useState("");
  /** Нажали «Войти», а поле пустое: об этом говорит само поле. */
  const [tried, setTried] = useState(false);
  const [loading, setLoading] = useState(false);

  /*
    Один адрес может быть заведён в нескольких организациях. Сервер не выбирает
    за человека — данные в них разные, — а отвечает 409 и называет их.
  */
  const [orgChoice, setOrgChoice] = useState<{ organizations: Array<{ tenantId: number; name: string }> } | null>(null);
  /** Выбранная организация: сервер попросил ещё и код — без неё он спрашивал бы организацию снова. */
  const [orgId, setOrgId] = useState<number | undefined>();
  /** Куда сейчас входят: кружок крутится на нажатой строке, а не на всех. */
  const [trying, setTrying] = useState<number | undefined>();

  // Полей на следующем шаге может и не быть — выбор организации: клавиатура осталась бы на нём.
  const go = (at: Step, way: -1 | 1) => afterKeyboard(() => { setError(""); setTried(false); setStep({ at, dir: way }); });
  const back = () => {
    if (loading) return;
    setCode(""); setOrgId(undefined);
    if (step === "code" && orgChoice) { go("org", -1); return; }
    setOrgChoice(null);
    go("start", -1);
  };
  useHardwareBack(step !== "start", back);

  const handleLogin = async (tenantId = orgId) => {
    setTried(true);
    if (!email.trim()) { emailRef.current?.focus(); return; }
    if (!password) { passwordRef.current?.focus(); return; }
    if (step === "code" && !code) { codeRef.current?.focus(); return; }
    setError(""); setTrying(tenantId); setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password, tenantId, code || undefined);
    } catch (e: unknown) {
      // Не отказ, а вопрос: в какой из организаций входим.
      if (e instanceof TenantChoiceRequired) { setOrgChoice({ organizations: e.organizations }); go("org", 1); return; }
      if (e instanceof TotpCodeRequired) { setOrgId(tenantId); go("code", 1); return; }
      setError(errorText(e));
    } finally { setLoading(false); }
  };

  /** Отпечаток открывает прежний вход. После выхода его нет — и предлагать нечего. */
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => { void sessionKey().then(key => setHasKey(!!key)); }, []);
  const { capabilities, biometricEnabled, loginWithBiometric: biometricAuth } = useBiometricAuth();
  const [biometricLoading, setBiometricLoading] = useState(false);
  const handleBiometricLogin = async () => {
    setBiometricLoading(true); setError("");
    try {
      if (!(await biometricAuth())) { setError(t("Биометрия не удалась", "Biometriya o'tmadi")); return; }
      if (await loginWithBiometric()) return;
      setHasKey(false);
      setError(t("Вход закончился — введите пароль", "Kirish muddati tugadi — parolni kiriting"));
    } catch (e: unknown) { setError(errorText(e)); }
    finally { setBiometricLoading(false); }
  };

  /*
    Предложить палец сразу, один раз. Ждём, пока возможности телефона
    прочитаны, и пропускаем кадр: системное окно нельзя поднимать, пока экран
    только строится. Уборка снимает запрос, если экран успел закрыться, —
    иначе окно всплывало поверх следующего.
  */
  const byFinger = hasKey && capabilities.hasHardware && capabilities.isEnrolled && biometricEnabled;
  const offered = useRef(false);
  useEffect(() => {
    if (offered.current || !byFinger) return;
    offered.current = true;
    const timer = setTimeout(() => { void handleBiometricLogin(); }, 0);
    return () => clearTimeout(timer);
  }, [byFinger]); // eslint-disable-line react-hooks/exhaustive-deps

  const [title, note] = {
    start: [t("Добро пожаловать", "Xush kelibsiz"), t("Войдите, чтобы начать рабочий день", "Ish kunini boshlash uchun kiring")],
    org: [t("Куда входим?", "Qayerga kiramiz?"), t("Эта почта есть в нескольких организациях", "Bu email bir nechta tashkilotda bor")],
    code: [t("Код из приложения", "Ilovadagi kod"), t("Шесть цифр из приложения-аутентификатора на вашем телефоне", "Telefoningizdagi autentifikator ilovasidagi olti raqam")],
  }[step];
  const enter = <MiniButton testID="login-submit" tone="solid" keepKeyboard height={54} label={t("Войти", "Kirish")} busy={loading} onPress={() => handleLogin()} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      {/* Часы и заряд стоят на плашке: в светлой теме она тёмная, а цвет организации может быть любым. */}
      <StatusBar style={luminance(colors.hero.ink) > 0.5 ? "light" : "dark"} />
      <KeyboardSpace>
        <ScrollView onLayout={e => setHeight(Math.round(e.nativeEvent.layout.height))} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never">
          <LoginHead title={title} note={note} tight={tight} onBack={step === "start" ? undefined : back} busy={loading} />
          <Animated.View key={step} testID={`login-${step}`} style={[{ gap: tight ? Spacing.md : Spacing.lg, paddingHorizontal: Spacing.xl, paddingTop: tight ? Spacing.md : Spacing.xl }, motion]}>
            {step === "start" ? (
              <>
                {/* Вход закончил сервер, а не человек: сказать, что работа цела, — иначе её вводят заново. */}
                {ended && !error ? (
                  <Said testID="login-ended" text={t("Вход закончился — введите пароль ещё раз. Всё, что не успело отправиться, сохранено и уйдёт само.", "Kirish muddati tugadi — parolni qayta kiriting. Yuborilmagan hamma narsa saqlangan va o'zi ketadi.")} />
                ) : null}
                <InputField testID="login-email" label="Email" words value={email} onChange={v => { setEmail(v); setOrgChoice(null); setOrgId(undefined); setError(""); }} inputRef={emailRef} placeholder="you@company.com"
                  autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" editable={!loading} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()}
                  error={tried && !email.trim() ? t("Введите email", "Emailni kiriting") : null} />
                <InputField testID="login-password" label={t("Пароль", "Parol")} secret words value={password} onChange={v => { setPassword(v); setOrgChoice(null); setOrgId(undefined); setError(""); }} inputRef={passwordRef} placeholder="••••••••"
                  autoCapitalize="none" autoCorrect={false} autoComplete="current-password" editable={!loading} returnKeyType="go" onSubmitEditing={() => handleLogin()}
                  error={tried && !password ? t("Введите пароль", "Parolni kiriting") : null} />
                {error ? <Said refused text={error} /> : null}
                {enter}
                {byFinger ? (
                  <PressableScale testID="login-finger" onPress={() => { void handleBiometricLogin(); }} disabled={biometricLoading || loading} haptic="light"
                    style={{ minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm, paddingHorizontal: Spacing.base, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: colors.bg.card, ...soft(isDark).raisedSm }}>
                    {biometricLoading ? <ActivityIndicator size="small" color={colors.accent.primary} /> : <Ionicons name={Platform.OS === "ios" ? "scan-outline" : "finger-print"} size={20} color={colors.accent.primary} />}
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.text.primary }}>
                      {Platform.OS === "ios" ? t("Войти с Face ID", "Face ID bilan kirish") : t("Войти с отпечатком", "Barmoq izi bilan kirish")}
                    </Text>
                  </PressableScale>
                ) : null}
                <Text style={{ textAlign: "center", fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{t("Email и пароль — те же, что на сайте", "Email va parol — saytdagi bilan bir xil")}</Text>
              </>
            ) : step === "org" && orgChoice ? (
              <>
                {error ? <Said refused text={error} /> : null}
                <Group>
                  {orgChoice.organizations.map(org => (
                    <Row key={org.tenantId} testID={`login-org-${org.tenantId}`} lead={<ShopAvatar id={org.tenantId} name={org.name} />} title={org.name} titleLines={2}
                      side={loading && trying === org.tenantId ? <ActivityIndicator size="small" color={colors.accent.primary} /> : undefined} chevron={!(loading && trying === org.tenantId)}
                      onPress={() => { if (!loading) void handleLogin(org.tenantId); }} />
                  ))}
                </Group>
              </>
            ) : (
              <>
                <InputField testID="login-totp" label={t("Код подтверждения", "Tasdiqlash kodi")} value={code} onChange={v => { setCode(v.replace(/\D/g, "").slice(0, 6)); setError(""); }} inputRef={codeRef} placeholder="123 456"
                  keyboardType="number-pad" autoComplete="one-time-code" autoFocus editable={!loading} returnKeyType="go" onSubmitEditing={() => handleLogin()}
                  error={error || (tried && !code ? t("Введите код", "Kodni kiriting") : null)} hint={t("Код меняется каждые полминуты", "Kod har yarim daqiqada almashadi")} />
                {enter}
              </>
            )}
          </Animated.View>
          <Text style={{ paddingTop: Spacing.xl, paddingBottom: insets.bottom + Spacing.lg, paddingHorizontal: Spacing.xl, textAlign: "center", fontFamily: Typography.fontRegular, fontSize: 12, lineHeight: 17, color: colors.text.tertiary }}>
            {"© " + today.slice(0, 4) + " " + company + " · " + t("версия", "versiya") + " " + (Constants.expoConfig?.version ?? "—")}
          </Text>
        </ScrollView>
      </KeyboardSpace>
    </View>
  );
}

/** Слова над кнопкой: отказ сервера или то, что вход закончился. */
function Said({ text, refused, testID }: { text: string; refused?: boolean; testID?: string }) {
  const colors = useThemeColors();
  const [bg, ink] = refused ? [colors.status.dangerDim, colors.status.dangerInk] : [colors.brand.primaryDim, colors.text.primary];
  return (
    <View accessibilityRole={refused ? "alert" : undefined} accessibilityLiveRegion={refused ? "assertive" : "none"} style={{ flexDirection: "row", gap: Spacing.sm, padding: Spacing.md, borderRadius: Radii.md, borderCurve: "continuous", backgroundColor: bg }}>
      <Feather name={refused ? "alert-circle" : "shield"} size={17} color={refused ? ink : colors.accent.primary} style={{ marginTop: 1 }} />
      <Text testID={testID} style={{ flex: 1, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: ink }}>{text}</Text>
    </View>
  );
}

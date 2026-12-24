import { Platform, Text, View } from "react-native";
import type Feather from "@expo/vector-icons/Feather";
import { useT } from "../i18n";
import { useThemeColors } from "../store/theme";
import { Spacing, Typography } from "../theme";
import { Group, IconTile } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";
import { Sheet } from "./kit/Sheet";
import type { Tone } from "./kit/tone";

/* ═══════════════════════════════════════════════════════════════════════════
   Предварительное раскрытие: что мы собираем и кто это видит.

   ── Почему это обязательно ──────────────────────────────────────────────────

   Правило Google Play про геолокацию в фоне звучит буквально так: приложение
   обязано показать заметное разъяснение ДО системного запроса разрешения, и
   человек должен согласиться отдельным действием. Приложение, которое сразу
   показывает системное окно, отклоняют — и это не придирка: системное окно
   говорит «разрешить доступ к местоположению», но не говорит, что след будет
   виден начальнику.

   У Apple то же по существу (раздел 5.1.1): назначение сбора объясняется до
   запроса, и объяснение должно быть конкретным.

   ── Почему это правильно и без магазинов ────────────────────────────────────

   Здесь следят за живым человеком на работе. Он имеет право знать до того,
   как нажал: что именно записывается, как часто, кто это увидит и как
   выключить. Экран, который прячет это за словом «Авто-трекинг», обманывает
   его — независимо от того, требует магазин раскрытия или нет.

   ── Чего здесь намеренно нет ───────────────────────────────────────────────

   Отказ — такая же кнопка: того же размера, рядом с согласием, всегда на виду.
   Закрыть окно любым способом — тоже отказ, и он не ведёт ни к каким
   последствиям в приложении. Согласие, вытянутое оформлением, — это не
   согласие, и оно не устоит ни перед проверкой магазина, ни перед разговором
   с человеком, который его дал.
   ═══════════════════════════════════════════════════════════════════════════ */

interface Props {
  visible: boolean;
  /** Человек согласился — за этим идёт системный запрос разрешения. */
  onAccept: () => void;
  /** Отказался или закрыл. Трекинг остаётся выключенным. */
  onDecline: () => void;
}

export function LocationDisclosure({ visible, onAccept, onDecline }: Props) {
  const colors = useThemeColors();
  const t = useT();

  const fact = (icon: keyof typeof Feather.glyphMap, tone: Tone, text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.base, paddingVertical: 11 }}>
      <IconTile icon={icon} tone={tone} size={34} />
      <Text style={{ flex: 1, minWidth: 0, fontFamily: Typography.fontMedium, fontSize: Typography.size.base, lineHeight: 20, color: colors.text.primary }}>{text}</Text>
    </View>
  );

  return (
    <Sheet
      testID="location-disclosure" visible={visible} onClose={onDecline}
      footer={
        <View style={{ flexDirection: "row", gap: Spacing.sm }}>
          {/* Своя заливка: в светлой теме тихая кнопка одного цвета со шторкой, и отказ читался бы надписью, а не кнопкой. */}
          <MiniButton grow height={52} tone="quiet" style={{ backgroundColor: colors.bg.elevated }} label={t("Не сейчас", "Hozir emas")} accessibilityLabel={t("Не разрешать запись местоположения", "Joylashuvni yozishga ruxsat bermaslik")} onPress={onDecline} />
          <MiniButton grow height={52} tone="solid" label={t("Разрешаю", "Ruxsat beraman")} accessibilityLabel={t("Разрешаю записывать местоположение", "Joylashuvni yozishga ruxsat beraman")} onPress={onAccept} />
        </View>
      }
    >
      <View style={{ alignItems: "center", gap: Spacing.md, paddingTop: Spacing.xs, paddingBottom: Spacing.lg }}>
        <IconTile icon="map-pin" size={56} />
        <Text accessibilityRole="header" style={{ textAlign: "center", fontFamily: Typography.fontExtraBold, fontSize: Typography.size.xl, lineHeight: 27, color: colors.text.primary }}>
          {t("Ваше местоположение увидит руководитель", "Joylashuvingizni rahbar ko'radi")}
        </Text>
      </View>
      <Group>
        {fact("navigation", "teal", t("Приложение будет записывать, где вы находитесь, — в том числе когда оно свёрнуто или экран выключен.", "Ilova qayerda ekaningizni yozib boradi — u yig'ilgan yoki ekran o'chiq bo'lganda ham."))}
        {/* На каждом телефоне — своя правда: iPhone у стоящего молчит, Android отмечает его раз в десять минут. */}
        {fact("clock", "amber", Platform.OS === "ios"
          ? t("Точка снимается при перемещении, не чаще одного раза в две минуты. Пока вы стоите на месте, не записывается ничего.", "Nuqta harakatlanganda olinadi, ikki daqiqada bir martadan ko'p emas. Bir joyda tursangiz, hech narsa yozilmaydi.")
          : t("В пути точка снимается не чаще одного раза в две минуты, на месте — примерно раз в десять минут.", "Yo'lda nuqta ikki daqiqada bir martadan ko'p olinmaydi, joyida turganda — taxminan o'n daqiqada bir."))}
        {fact("check-circle", "green", t("Когда вы отмечаете визит, точка ставится отдельно — и при выключенном слежении.", "Tashrifni belgilaganingizda nuqta alohida qo'yiladi — kuzatuv o'chiq bo'lsa ham."))}
        {fact("eye", "indigo", t("След за рабочий день видят супервайзер и руководитель вашей организации — на карте и в отчётах. Больше он не передаётся никому.", "Ish kunidagi yo'lingizni tashkilotingiz supervayzeri va rahbari ko'radi — xaritada va hisobotlarda. Boshqa hech kimga berilmaydi."))}
        {fact("battery-charging", "blue", t("Вместе с точкой отправляется уровень заряда телефона — чтобы в офисе понимали, почему связь пропала.", "Nuqta bilan birga telefon zaryadi ham yuboriladi — ofis aloqa nega uzilganini tushunishi uchun."))}
        {fact("toggle-left", "coral", t("Слежение остаётся включённым и после перезагрузки телефона, и когда вы войдёте снова. Выключить можно в любой момент этим же переключателем: запись прекращается сразу.", "Kuzatuv telefon qayta yoqilganda ham, qayta kirganingizda ham yoqilgan bo'lib qoladi. Istalgan vaqtda shu tugma bilan o'chirish mumkin: yozish darhol to'xtaydi."))}
      </Group>
      <Text style={{ marginTop: Spacing.base, paddingHorizontal: Spacing.xs, fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>
        {t("Данные о местоположении собираются для учёта рабочих визитов и подтверждения доставок. Подробнее — в политике конфиденциальности на сайте warehouse-pro.uz.", "Joylashuv ma'lumotlari ish tashriflarini hisobga olish va yetkazishni tasdiqlash uchun yig'iladi. Batafsil — warehouse-pro.uz saytidagi maxfiylik siyosatida.")}
      </Text>
    </Sheet>
  );
}

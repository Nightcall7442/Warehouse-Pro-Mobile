/**
 * Список строками в одной карточке — как в настройках телефона.
 *
 * Раньше каждая строка была отдельной карточкой со своей рамкой, тенью и
 * отступами: на экран помещалось четыре магазина из ста, и выглядело это
 * лентой веб-страницы. Здесь строки лежат на одной поверхности, между ними
 * тонкая линия от текста, под пальцем строка подсвечивается.
 */
import React from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useThemeColors, useThemeStore } from "../../store/theme";
import { Radii, Spacing, Typography, soft } from "../../theme";
import { PressableRow, PressableScale, ShimmerSkeleton } from "../Animated";
import { OnBackdrop, useStateTone, useTone, type StateTone, type Tone } from "./tone";

type IconName = keyof typeof Feather.glyphMap;

/** Цветная плитка со значком. */
export function IconTile({ icon, tone = "brand", size = 40 }: { icon: IconName; tone?: Tone; size?: number }) {
  const color = useTone(tone);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: color + "26" }}>
      <Feather name={icon} size={Math.round(size * 0.46)} color={color} />
    </View>
  );
}

/** Состояние одним словом: «Посещён», «Доставлен». Всегда в одну строку. */
export function StatePill({ label, tone, solid }: { label: string; tone: StateTone; solid?: boolean }) {
  const colors = useThemeColors();
  const quiet = useStateTone(tone);
  const [bg, ink] = solid ? [colors.brand.primary, colors.brand.ink] : quiet;
  return (
    <View style={{ flexShrink: 0, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radii.full, backgroundColor: bg }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontSemibold, fontSize: 12, lineHeight: 16, color: ink }}>{label}</Text>
    </View>
  );
}

/** Название блока и ссылка справа. */
export function SectionHead({ title, count, action, onAction, style }: {
  title: string; count?: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeColors();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 32, marginBottom: Spacing.xs, paddingHorizontal: Spacing.xs }, style]}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontFamily: Typography.fontBold, fontSize: Typography.size.lg, color: colors.text.primary }}>{title}</Text>
      {count ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.base, color: colors.text.tertiary, fontVariant: ["tabular-nums"] }}>{count}</Text> : null}
      <View style={{ flex: 1 }} />
      {action && onAction ? (
        <PressableScale onPress={onAction} haptic="none" hitSlop={{ top: 10, bottom: 10, left: 12, right: 8 }} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Text style={{ fontFamily: Typography.fontSemibold, fontSize: Typography.size.base, color: colors.accent.primary }}>{action}</Text>
          <Feather name="chevron-right" size={17} color={colors.accent.primary} />
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Поверхность под строки. Скругление и тень — здесь, строки плоские. */
export function Group({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    // Обрезка внутри, тень снаружи: overflow на той же поверхности срезает тень.
    <View testID={testID} style={[{ backgroundColor: colors.bg.card, borderRadius: Radii.xl, borderCurve: "continuous", ...soft(isDark).raised }, style]}>
      <View style={{ borderRadius: Radii.xl - 1, borderCurve: "continuous", overflow: "hidden" }}>
        {/* Карточка белая и в окне: тихая заливка на ней снова серая. */}
        <OnBackdrop value={false}>
          {rows.map((row, i) => (
            <React.Fragment key={(row as React.ReactElement).key ?? i}>
              {i > 0 ? <View style={{ height: 1, marginLeft: Spacing.lg, backgroundColor: colors.border.subtle }} /> : null}
              {row}
            </React.Fragment>
          ))}
        </OnBackdrop>
      </View>
    </View>
  );
}

/** Строки, которые ещё едут: той же высоты, что настоящие, — список не прыгает. */
export function RowsSkeleton({ count = 3, lead = 40 }: { count?: number; lead?: number }) {
  return (
    <Group>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 62, paddingHorizontal: Spacing.lg }}>
          {lead ? <ShimmerSkeleton width={lead} height={lead} radius={lead * 0.3} /> : null}
          <View style={{ flex: 1, gap: 7 }}>
            <ShimmerSkeleton width={i % 2 ? "52%" : "66%"} height={13} radius={6} />
            <ShimmerSkeleton width={i % 2 ? "74%" : "44%"} height={11} radius={5} />
          </View>
          <ShimmerSkeleton width={58} height={22} radius={11} />
        </View>
      ))}
    </Group>
  );
}

/**
 * Поверхность строки длинного списка (FlatList): там карточку целиком не
 * обернуть, поэтому верхняя и нижняя строки сами держат скругление.
 */
export function GroupedCell({ first, last, children }: { first: boolean; last: boolean; children: React.ReactNode }) {
  const colors = useThemeColors();
  const isDark = useThemeStore(s => s.isDark);
  const edge = isDark ? 1 : 0;
  return (
    <View style={{
      backgroundColor: colors.bg.card, borderCurve: "continuous", overflow: "hidden", borderColor: colors.border.default,
      borderLeftWidth: edge, borderRightWidth: edge, borderTopWidth: first ? edge : 0, borderBottomWidth: last ? edge : 0,
      borderTopLeftRadius: first ? Radii.xl : 0, borderTopRightRadius: first ? Radii.xl : 0,
      borderBottomLeftRadius: last ? Radii.xl : 0, borderBottomRightRadius: last ? Radii.xl : 0,
    }}>
      {first ? null : <View style={{ height: 1, marginLeft: Spacing.lg, backgroundColor: colors.border.subtle }} />}
      {children}
    </View>
  );
}

export interface RowProps {
  title: string;
  /** Сколько строк может занять имя; обычно одна. */
  titleLines?: number;
  /** Подпись над именем: «Долги · 4 магазина» над суммой. Длинное слово и длинная сумма в одну строку на 360 точках не встают. */
  kicker?: string;
  subtitle?: string | null;
  /** Сколько строк может занять пояснение; обычно одна. */
  subtitleLines?: number;
  /** Третья строка цветом: то, ради чего строку открывают. */
  note?: { text: string; color: string; lines?: number; /** Во всю ширину под строкой: длинная причина не теснится рядом с суммой. */ wide?: boolean };
  /** Слева: значок плиткой, время, фото. */
  lead?: React.ReactNode;
  /** Справа крупно: сумма, число. */
  value?: string;
  valueColor?: string;
  /** Справа под значением или вместо него. */
  side?: React.ReactNode;
  /**
   * Кнопка справа. Лежит поверх строки, а не внутри неё: вложенную кнопку
   * чтение с экрана не видит — для него вся строка одна большая.
   */
  action?: React.ReactNode;
  /** Сколько места она занимает. */
  actionWidth?: number;
  /** Кнопка слева, отдельно от строки: отметить группу, не раскрывая её (CheckColumn). */
  before?: React.ReactNode;
  /** Под строками во всю ширину. */
  below?: React.ReactNode;
  /**
   * Кнопки под строкой, которая сама нажимается: рядом с ней, а не внутри.
   * Вложенную кнопку чтение с экрана не видит — до неё было не добраться.
   */
  buttons?: React.ReactNode;
  /** Вправо — откроется другой экран; вниз и вверх — раскроется здесь же. */
  chevron?: boolean | "down" | "up";
  /** Дело сделано: имя тише, состояние видно как раньше. */
  dim?: boolean;
  /** Нажатие отмечает строку: чтение с экрана скажет, отмечена ли она. */
  checked?: boolean;
  /** Отметить можно только одну из строк. */
  radio?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
}

/** Строка: слева знак, посередине имя и пояснение, справа число или состояние. */
export function Row({ title, titleLines = 1, kicker, subtitle, subtitleLines = 1, note, lead, value, valueColor, side, action, actionWidth = 40, before, below, buttons, chevron, dim, checked, radio, onPress, onLongPress, testID, accessibilityLabel }: RowProps) {
  const colors = useThemeColors();
  const said = note ? <Text numberOfLines={note.lines ?? 1} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, lineHeight: 18, color: note.color, marginTop: note.wide ? Spacing.xs : 0 }}>{note.text}</Text> : null;
  const body = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md, minHeight: 40 }}>
        {lead}
        <View style={{ flex: 1, minWidth: 0 }}>
          {kicker ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{kicker}</Text> : null}
          <Text numberOfLines={titleLines} style={{ fontFamily: kicker ? Typography.fontBold : dim ? Typography.fontMedium : Typography.fontSemibold, fontSize: kicker ? 16 : Typography.size.md, lineHeight: kicker ? 23 : 21, color: dim ? colors.text.secondary : colors.text.primary, fontVariant: kicker ? ["tabular-nums"] : undefined }}>{title}</Text>
          {subtitle ? <Text numberOfLines={subtitleLines} style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: dim ? colors.text.tertiary : colors.text.secondary, marginTop: 1 }}>{subtitle}</Text> : null}
          {note?.wide ? null : said}
        </View>
        {value || side ? (
          <View style={{ alignItems: "flex-end", gap: 3, flexShrink: 0, maxWidth: "48%" }}>
            {value ? <Text numberOfLines={1} style={{ fontFamily: Typography.fontBold, fontSize: Typography.size.md, lineHeight: 21, color: valueColor ?? colors.text.primary, fontVariant: ["tabular-nums"] }}>{value}</Text> : null}
            {side}
          </View>
        ) : null}
        {chevron ? <Feather name={chevron === true ? "chevron-right" : `chevron-${chevron}`} size={18} color={colors.text.tertiary} style={{ marginLeft: -4 }} /> : null}
      </View>
      {note?.wide ? said : null}
      {below}
    </>
  );
  const pad: ViewStyle = { paddingLeft: before ? 0 : Spacing.lg, paddingTop: 11, paddingBottom: buttons ? Spacing.xs : 11, paddingRight: action ? Spacing.lg + actionWidth + Spacing.md : Spacing.lg };
  const line = onPress
    ? <PressableRow testID={testID} onPress={onPress} onLongPress={onLongPress} accessibilityLabel={accessibilityLabel} accessibilityRole={checked === undefined ? "button" : radio ? "radio" : "checkbox"} accessibilityState={checked === undefined ? undefined : { checked }} style={pad}>{body}</PressableRow>
    : <View testID={testID} style={pad}>{body}</View>;
  const row = buttons ? <View>{line}<View style={{ paddingLeft: before ? 0 : Spacing.lg, paddingRight: Spacing.lg, paddingTop: Spacing.xs, paddingBottom: 11 }}>{buttons}</View></View> : line;
  if (before) return <View style={{ flexDirection: "row" }}>{before}<View style={{ flex: 1, minWidth: 0 }}>{row}</View></View>;
  if (!action) return row;
  return (
    <View>
      {row}
      <View pointerEvents="box-none" style={{ position: "absolute", top: 0, bottom: 0, right: Spacing.lg, width: actionWidth, alignItems: "center", justifyContent: "center" }}>{action}</View>
    </View>
  );
}

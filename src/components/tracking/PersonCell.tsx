/** Сотрудник в «Слежении»: на связи ли, когда был сигнал и сколько заряда. Нажали — подробности тут же. */
import React from "react";
import { Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useT } from "../../i18n";
import { agoWords, type OnMap } from "../../lib/people-on-map";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing, Typography } from "../../theme";
import { PersonFace } from "../director/PersonFace";
import { GroupedCell, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { OnBackdrop } from "../kit/tone";

export const PersonCell = React.memo(function PersonCell({ person: p, name, now, open, first, last, onPick, onPage }: {
  person: OnMap; name: string; now: number;
  /** Выбран: карта стоит на нём. */
  open: boolean; first: boolean; last: boolean;
  onPick: (person: OnMap) => void;
  /** Страница сотрудника; не у всех ролей она есть. */
  onPage?: (id: number) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const online = p.seen?.online === true;
  const when = p.seen && agoWords(p.seen.at, now, t);
  const state = !when ? t("за сутки ни одной точки", "bir kunda birorta nuqta yo'q")
    : online ? t(`На связи · ${when}`, `Aloqada · ${when}`) : t(`Сигнал был ${when}`, `Signal ${when}`);
  const battery = p.seen?.battery ?? null;
  const more = !open ? null
    : !p.seen ? t("Возможно, у человека выключено авто-слежение или телефон не разрешает его.", "Ehtimol, avto-kuzatuv o'chirilgan yoki telefon unga ruxsat bermayapti.")
    : p.place?.accuracy ? t(`Место известно с точностью ±${Math.round(p.place.accuracy)} м`, `Joyi ±${Math.round(p.place.accuracy)} m aniqlikda ma'lum`) : null;

  return (
    <GroupedCell first={first} last={last}>
      <View style={open ? { backgroundColor: colors.brand.primaryDim } : undefined}>
        <Row
          testID={`person-${p.id}`} onPress={() => onPick(p)} radio checked={open}
          accessibilityLabel={dots(name, state, battery !== null && t(`заряд ${battery} %`, `quvvat ${battery} %`), p.mocked && t("точка подменена", "nuqta almashtirilgan"))}
          lead={<PersonFace id={p.id} name={name} online={online} />} title={name} subtitle={state}
          note={p.mocked ? { text: t("Точка подменена программой", "Nuqta dastur bilan almashtirilgan"), color: colors.status.dangerInk, lines: 2 } : undefined}
          side={battery !== null ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Feather name="battery" size={15} color={battery >= 50 ? colors.status.successInk : battery >= 20 ? colors.status.warningInk : colors.status.dangerInk} />
              <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: Typography.fontMedium, fontSize: Typography.size.sm, color: colors.text.secondary, fontVariant: ["tabular-nums"] }}>{battery} %</Text>
            </View>
          ) : undefined}
          buttons={more || (open && onPage) ? (
            <View style={{ gap: Spacing.sm }}>
              {more ? <Text testID="person-more" style={{ fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary }}>{more}</Text> : null}
              {open && onPage ? <View style={{ flexDirection: "row" }}><OnBackdrop value><MiniButton testID="person-page" tone="quiet" height={40} icon="user" label={t("Страница сотрудника", "Xodim sahifasi")} onPress={() => onPage(p.id)} /></OnBackdrop></View> : null}
            </View>
          ) : undefined}
        />
      </View>
    </GroupedCell>
  );
});

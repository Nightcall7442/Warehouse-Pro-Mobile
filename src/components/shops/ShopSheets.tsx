/** Две шторки вкладки «Магазины»: мои рабочие зоны и маршрут по ближайшим. */
import React, { useMemo, useState } from "react";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { Shop, Territory } from "../../api";
import { getEstimatedTime } from "../../hooks/useLocation";
import { useT } from "../../i18n";
import { openMap } from "../../lib/outside";
import { plural } from "../../lib/plural";
import { ROUTE_LIMIT, distanceText, legsKm, routeAround, routeUrl, type Spot } from "../../lib/shop-list";
import { dots } from "../../lib/text";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { EmptyNote } from "../kit/EmptyNote";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { Segmented } from "../kit/Segmented";
import { Sheet } from "../kit/Sheet";
import { ShopAvatar } from "../kit/ShopAvatar";

export function WorkZonesSheet({ visible, zones, onClose }: { visible: boolean; zones: readonly Territory[]; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t("Мои рабочие зоны", "Mening ish hududlarim")} testID="work-zones">
      {zones.length === 0 ? <EmptyNote compact icon="map" title={t("Нет рабочих зон", "Ish hududlari yo'q")} /> : (
        <Group>
          {zones.map(z => (
            <Row key={z.id} title={z.name} lead={z.color
              ? <View style={{ width: 40, height: 40, borderRadius: 12, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: z.color + "26" }}><Feather name="map-pin" size={18} color={z.color} /></View>
              : <IconTile icon="map-pin" />} />
          ))}
        </Group>
      )}
    </Sheet>
  );
}

const RADII = ["1", "3", "5", "10", "25"] as const;
type Radius = (typeof RADII)[number];

export function RouteSheet({ visible, shops, me, onClose, onOpen }: {
  visible: boolean; shops: readonly Shop[]; me: Spot | null; onClose: () => void; onOpen: (shop: Shop) => void;
}) {
  const t = useT();
  const colors = useThemeColors();
  const [radius, setRadius] = useState<Radius>("5");
  const way = useMemo(() => (visible && me ? routeAround(shops, me, Number(radius)) : []), [visible, me, shops, radius]);
  const legs = useMemo(() => (me ? legsKm(way, me) : []), [way, me]);
  const total = legs.reduce((a, b) => a + b, 0);
  const n = way.length;
  return (
    <Sheet
      visible={visible} onClose={onClose} title={t("Маршрут по ближайшим", "Yaqin do'konlar bo'ylab")} testID="route-sheet"
      subtitle={n === 0 ? undefined : dots(
        n >= ROUTE_LIMIT ? t(`Ближайшие ${ROUTE_LIMIT}`, `Eng yaqin ${ROUTE_LIMIT} ta`) : t(`${n} ${plural(n, "магазин", "магазина", "магазинов")}`, `${n} ta do'kon`),
        "~" + distanceText(total), "~" + getEstimatedTime(total),
      )}
      footer={n > 0 ? <MiniButton tone="solid" height={52} icon="navigation" label={t("Открыть в картах", "Xaritada ochish")} onPress={() => { onClose(); openMap(routeUrl(way)); }} style={{ alignSelf: "stretch" }} /> : undefined}
    >
      <View style={{ gap: Spacing.md }}>
        <Segmented items={RADII.map(key => ({ key, label: t(`${key} км`, `${key} km`) }))} value={radius} onChange={setRadius} label={t("В каком радиусе", "Qaysi radiusda")} />
        {n === 0 ? (
          <EmptyNote compact icon="map-pin" title={t("Рядом магазинов нет", "Yaqin atrofda do'kon yo'q")} text={t(`В пределах ${radius} км ни одного магазина с точкой на карте.`, `${radius} km ichida xaritada belgilangan do'kon yo'q.`)} />
        ) : (
          <Group>
            {way.map((s, i) => (
              <Row key={s.id} title={`${i + 1}. ${s.name}`} subtitle={dots(i === 0 ? distanceText(legs[i]) : t("ещё ", "yana ") + distanceText(legs[i]), s.address)} lead={<ShopAvatar id={s.id} name={s.name} photo={s.photoUrl} size={36} />}
                note={Number(s.debt ?? 0) > 0 ? { text: t("есть долг", "qarzi bor"), color: colors.status.dangerInk } : undefined} chevron onPress={() => { onClose(); onOpen(s); }} />
            ))}
          </Group>
        )}
      </View>
    </Sheet>
  );
}

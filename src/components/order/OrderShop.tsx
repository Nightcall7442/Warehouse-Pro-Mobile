/** Кому заказ: магазин строкой — открыть его карточку или сразу позвонить. */
import React from "react";
import { useRouter } from "expo-router";
import type { Order, OrderDetail } from "../../api";
import { useT } from "../../i18n";
import { formatMoney } from "../../store/branding";
import { useThemeColors } from "../../store/theme";
import { Group, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ShopAvatar } from "../kit/ShopAvatar";

export function OrderShop({ order, acts, call }: {
  order: Order & Partial<OrderDetail>;
  /** Курьеру карточка магазина закрыта: сервер ему на неё не отвечает. */
  acts: boolean;
  /** Кнопка звонка в строке; у курьера она стоит плиткой выше. */
  call: (() => void) | null;
}) {
  const t = useT();
  const router = useRouter();
  const colors = useThemeColors();
  const { shop } = order;
  const id = shop?.id ?? order.shopId;
  const name = shop?.name ?? order.shopName ?? "—";
  const debt = Number(shop?.debt ?? 0);
  const place = [shop?.address, shop?.city].map(x => x?.trim()).filter(Boolean).join(", ");
  const open = acts && id ? () => router.push(`/shop/${id}`) : undefined;
  return (
    <Group testID="order-shop">
      <Row
        title={name} titleLines={2} subtitle={place || null} lead={<ShopAvatar id={id ?? 0} name={name} photo={shop?.photoUrl} />}
        note={acts && debt > 0 ? { text: t(`Долг ${formatMoney(debt)}`, `Qarz ${formatMoney(debt)}`), color: colors.status.dangerInk } : !acts && shop?.ownerName ? { text: t(`Владелец: ${shop.ownerName}`, `Egasi: ${shop.ownerName}`), color: colors.text.secondary } : undefined}
        onPress={open} chevron={open && !call ? true : undefined}
        action={call ? <MiniButton icon="phone" height={44} accessibilityLabel={t(`Позвонить: ${name}`, `Qo'ng'iroq: ${name}`)} onPress={call} /> : undefined} actionWidth={44}
      />
    </Group>
  );
}

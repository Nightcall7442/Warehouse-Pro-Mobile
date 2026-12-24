/** Последние заказы строками: магазин, время, сумма, состояние. Начальнику — чей заказ, агенту — номер: своё имя он знает. */
import React from "react";
import { useRouter } from "expo-router";
import { formatMoney } from "../../store/branding";
import { clock } from "../../lib/dates";
import { orderStatusLabel } from "../../lib/order-status";
import { orderTone } from "../../lib/order-tone";
import { Group, Row, StatePill } from "../kit/Group";

export function OrderRows({ orders, showAgent }: {
  showAgent?: boolean;
  orders: readonly { id: number; orderNumber: string; shopName?: string | null; agentName?: string | null; total: string | number; status: string; createdAt: string }[];
}) {
  const router = useRouter();
  return (
    <Group>
      {orders.map(o => (
        <Row key={o.id} title={o.shopName ?? o.orderNumber} subtitle={[clock(o.createdAt), (showAgent && o.agentName) || o.orderNumber].filter(Boolean).join(" · ")}
          value={formatMoney(o.total)} side={<StatePill label={orderStatusLabel(o.status)} tone={orderTone(o.status)} />} onPress={() => router.push(`/order/${o.id}`)} />
      ))}
    </Group>
  );
}

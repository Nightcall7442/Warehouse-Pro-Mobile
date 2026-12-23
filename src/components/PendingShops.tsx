import { Alert, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Spacing, Typography } from "../theme";
import { useThemeColors } from "../store/theme";
import { useT } from "../i18n";
import { plural } from "../lib/plural";
import { dots } from "../lib/text";
import { useOfflineStore } from "../store/offline";
import { useShopQueue, useMyPendingShops, isRejectedShop, type PendingShop } from "../store/shop-queue";
import { Group, IconTile, Row, StatePill } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";

/**
 * Магазины, заведённые без связи, — наверху вкладки «Магазины», пока не ушли.
 *
 * Открыть карточку нельзя: номера на сервере у магазина ещё нет. Заказ
 * оформить можно сразу. Отвергнутый сервером показывает причину и
 * «Повторить» / «Убрать» — как визит на плане; «Убрать» есть у любой
 * неудачной попытки (см. ниже про 403).
 */
export function PendingShops() {
  const shops = useMyPendingShops();
  if (shops.length === 0) return null;
  return <Group style={{ marginTop: Spacing.xs, marginBottom: Spacing.sm }}>{shops.map(s => <PendingShopCard key={s.localId} shop={s} />)}</Group>;
}

function PendingShopCard({ shop }: { shop: PendingShop }) {
  const t = useT();
  const colors = useThemeColors();
  const router = useRouter();
  const qc = useQueryClient();
  const retry = useShopQueue(s => s.retry);
  const remove = useShopQueue(s => s.remove);
  const waiting = useOfflineStore(s => s.orders.filter(o => !o.synced && o.input.shopId === shop.localId).length);
  const rejected = isRejectedShop(shop);
  const name = shop.input.name;

  const confirmRemove = () => {
    const what = waiting > 0
      ? t(`«${name}» и ${waiting} ${plural(waiting, "заказ", "заказа", "заказов")} на него не будут отправлены.`, `«${name}» va unga ${waiting} ta buyurtma yuborilmaydi.`)
      : t(`«${name}» не будет отправлен.`, `«${name}» yuborilmaydi.`);
    Alert.alert(
      t("Убрать магазин?", "Do'konni olib tashlaysizmi?"),
      t(`${what} Отменить нельзя.`, `${what} Qaytarib bo'lmaydi.`),
      [
        { text: t("Отмена", "Bekor"), style: "cancel" },
        { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void remove(shop.localId); } },
      ],
    );
  };

  const onRetry = async () => {
    await retry(shop.localId);
    qc.invalidateQueries({ queryKey: ["shops"] });
    qc.invalidateQueries({ queryKey: ["availableShops"] });
    qc.invalidateQueries({ queryKey: ["myOrders"] });
  };

  const small = { fontFamily: Typography.fontRegular, fontSize: Typography.size.sm, lineHeight: 18, color: colors.text.secondary } as const;
  return (
    <View style={{ paddingBottom: Spacing.base }}>
      <Row
        title={name} subtitle={dots(shop.input.ownerName, shop.input.city, shop.input.address) || "—"}
        lead={<IconTile icon={rejected ? "alert-circle" : "upload-cloud"} tone={rejected ? "red" : "amber"} size={40} />}
      />
      <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.sm }}>
        {rejected ? (
          <Text numberOfLines={4} style={{ ...small, fontFamily: Typography.fontMedium, color: colors.status.dangerInk }}>
            {t("Сервер не принял магазин: ", "Server do'konni qabul qilmadi: ")}{shop.error}
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: "row" }}><StatePill tone="warning" label={t("Новый · ждёт отправки", "Yangi · yuborishni kutmoqda")} /></View>
            {/* Сервер ответил, но не навсегда (403 при истёкшей подписке): причина
                видна, а магазин уйдёт сам следующим проходом. */}
            {shop.status_ === "failed" && shop.error ? <Text numberOfLines={3} style={small}>{t("Последняя попытка: ", "Oxirgi urinish: ")}{shop.error}</Text> : null}
          </>
        )}
        {waiting > 0 ? (
          <Text style={small}>{t(`${waiting} ${plural(waiting, "заказ ждёт", "заказа ждут", "заказов ждут")} его отправки`, `${waiting} ta buyurtma uning yuborilishini kutmoqda`)}</Text>
        ) : null}
        <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: 2 }}>
          {rejected
            ? <MiniButton grow icon="refresh-cw" label={t("Повторить", "Qayta")} onPress={() => { void onRetry(); }} />
            : <MiniButton grow icon="shopping-cart" label={t("Заказ", "Buyurtma")} onPress={() => router.push({ pathname: "/order/new", params: { shopId: String(shop.localId), shopName: name } })} />}
          {/* «Убрать» — у любой неудачной карточки, не только отвергнутой. 403
              повторяемый (подписка истекла — уйдёт сам), но тот же 403 приходит,
              когда роль агента больше не заводит магазины, — и тогда навсегда:
              без этой кнопки магазин и его заказы висели бы на телефоне вечно. */}
          {shop.status_ === "failed" ? <MiniButton grow tone="quiet" icon="x" label={t("Убрать", "Olib tashlash")} onPress={confirmRemove} /> : null}
        </View>
      </View>
    </View>
  );
}

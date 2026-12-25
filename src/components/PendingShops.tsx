import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Spacing, Typography } from "../theme";
import { useThemeColors } from "../store/theme";
import { useT } from "../i18n";
import { ask } from "../lib/ask";
import { plural } from "../lib/plural";
import { dots } from "../lib/text";
import { sendNote } from "../lib/unsent";
import { useOfflineStore } from "../store/offline";
import { useShopQueue, useMyPendingShops, isRejectedShop, type PendingShop } from "../store/shop-queue";
import { Group, IconTile, Row, SectionHead, StatePill } from "./kit/Group";
import { MiniButton } from "./kit/MiniButton";

/**
 * Магазины, заведённые без связи, — наверху вкладки «Магазины», пока не ушли.
 *
 * Открыть карточку нельзя: номера на сервере у магазина ещё нет. Заказ
 * оформить можно сразу. Отвергнутый сервером показывает причину, а «Исправить»
 * открывает его анкету: убрать — значит убрать и заказы на него. «Убрать» есть
 * у любой неудачной попытки (см. ниже про 403).
 *
 * page — на странице «Не отправлено»: с заголовком и без «Заказ», туда приходят не за ним.
 */
export function PendingShops({ page = false }: { page?: boolean }) {
  const t = useT();
  const shops = useMyPendingShops();
  if (shops.length === 0) return null;
  const cards = shops.map(s => <PendingShopCard key={s.localId} shop={s} page={page} />);
  if (page) return <View><SectionHead title={t("Новые магазины", "Yangi do'konlar")} count={String(shops.length)} /><Group>{cards}</Group></View>;
  return <Group style={{ marginTop: Spacing.xs, marginBottom: Spacing.sm }}>{cards}</Group>;
}

function PendingShopCard({ shop, page }: { shop: PendingShop; page: boolean }) {
  const t = useT();
  const colors = useThemeColors();
  const router = useRouter();
  const retry = useShopQueue(s => s.retry);
  const remove = useShopQueue(s => s.remove);
  const waiting = useOfflineStore(s => s.orders.filter(o => !o.synced && o.input.shopId === shop.localId).length);
  const rejected = isRejectedShop(shop);
  const name = shop.input.name;

  const confirmRemove = () => {
    const what = waiting > 0
      ? t(`«${name}» и ${waiting} ${plural(waiting, "заказ", "заказа", "заказов")} на него не будут отправлены.`, `«${name}» va unga ${waiting} ta buyurtma yuborilmaydi.`)
      : t(`«${name}» не будет отправлен.`, `«${name}» yuborilmaydi.`);
    ask(
      t("Убрать магазин?", "Do'konni olib tashlaysizmi?"),
      t(`${what} Отменить нельзя.`, `${what} Qaytarib bo'lmaydi.`),
      [
        { text: t("Отмена", "Bekor"), style: "cancel" },
        { text: t("Убрать", "Olib tashlash"), style: "destructive", onPress: () => { void remove(shop.localId); } },
      ],
    );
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
                видна, а магазин уйдёт сам. */}
            {shop.status_ === "failed" ? <Text numberOfLines={3} style={small}>{sendNote(shop).text}</Text> : null}
          </>
        )}
        {waiting > 0 ? (
          <Text style={small}>{t(`${waiting} ${plural(waiting, "заказ ждёт", "заказа ждут", "заказов ждут")} его отправки`, `${waiting} ta buyurtma uning yuborilishini kutmoqda`)}</Text>
        ) : null}
        {page && shop.status_ !== "failed" ? null : <View style={{ flexDirection: "row", gap: Spacing.sm, marginTop: 2 }}>
          {rejected ? (
            <>
              <MiniButton testID={`fix-shop${shop.localId}`} grow icon="edit-2" label={t("Исправить", "Tuzatish")} onPress={() => router.push({ pathname: "/shop/new", params: { fix: String(shop.localId) } })} />
              <MiniButton grow tone="quiet" label={t("Повторить", "Qayta")} onPress={() => { void retry(shop.localId); }} />
              <MiniButton tone="quiet" icon="trash-2" style={{ width: 48 }} accessibilityLabel={t("Убрать", "Olib tashlash")} onPress={confirmRemove} />
            </>
          ) : page ? null : <MiniButton grow icon="shopping-cart" label={t("Заказ", "Buyurtma")} onPress={() => router.push({ pathname: "/order/new", params: { shopId: String(shop.localId), shopName: name } })} />}
          {/* «Убрать» — у любой неудачной карточки, не только отвергнутой. 403
              повторяемый (подписка истекла — уйдёт сам), но тот же 403 приходит,
              когда роль агента больше не заводит магазины, — и тогда навсегда:
              без этой кнопки магазин и его заказы висели бы на телефоне вечно. */}
          {shop.status_ === "failed" && !rejected ? <MiniButton grow tone="quiet" icon="x" label={t("Убрать", "Olib tashlash")} onPress={confirmRemove} /> : null}
        </View>}
      </View>
    </View>
  );
}

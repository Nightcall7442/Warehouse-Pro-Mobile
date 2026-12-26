/** Что ответил последний код: товар, «такого нет» или «не удалось спросить». */
import React, { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import type { Product } from "../../api";
import type { Scanned } from "../../hooks/useScannedProduct";
import { useToday } from "../../hooks/useToday";
import { useLang, useT } from "../../i18n";
import { errorText } from "../../lib/error-text";
import { liveMarkdown, markdownUntil } from "../../lib/sell-first";
import { dots } from "../../lib/text";
import { formatQty, unitShort } from "../../lib/units";
import { formatMoney } from "../../store/branding";
import { useCartStore, useMyCartLines } from "../../store/cart";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { AmountWindow } from "../goods/AmountWindow";
import { Group, IconTile, Row } from "../kit/Group";
import { MiniButton } from "../kit/MiniButton";
import { ProductPic } from "../kit/ProductPic";
import { Stepper } from "../kit/Stepper";

const Below = ({ children }: { children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md }}>{children}</View>
);

function Found({ product }: { product: Product }) {
  const colors = useThemeColors();
  const router = useRouter();
  const t = useT();
  const lang = useLang();
  const add = useCartStore(s => s.add);
  const put = useCartStore(s => s.put);
  const [typing, setTyping] = useState(false);
  const line = useMyCartLines().find(l => l.productId === product.id);
  const unit = unitShort(product.unit, lang);
  const stock = Number(product.available ?? 0);
  const today = useToday();
  const mark = stock > 0 ? liveMarkdown(product, today) : null;
  const left = t(`Остаток ${formatQty(stock)} ${unit}`, `Qoldiq ${formatQty(stock)} ${unit}`);
  return (
    <>
    <Group testID="scan-found">
      <Row
        lead={<ProductPic photo={product.photoUrl} />} title={product.name} titleLines={2} subtitle={`${formatMoney(product.unitPrice)} / ${unit}`}
        note={stock > 0
          ? { text: dots(left, mark && t(`продать первым, до ${markdownUntil(mark)}`, `birinchi soting, ${markdownUntil(mark)} gacha`)), color: mark ? colors.status.warningInk : colors.text.secondary }
          : { text: t("Нет на складе", "Omborda yo'q"), color: colors.status.dangerInk }}
        chevron onPress={() => router.push(`/product/${product.id}`)}
      />
      {stock > 0 ? (
        <Below>
          {line
            ? <Stepper testID="scan-qty" value={`${formatQty(line.quantity)} ${unit}`} onLess={() => add(product, -1)} onMore={() => add(product, 1)} moreOff={Number(line.quantity) >= stock} onType={() => setTyping(true)} />
            : <MiniButton testID="scan-add" tone="solid" icon="plus" height={44} grow label={t("В заказ", "Buyurtmaga")} onPress={() => add(product, 1)} />}
        </Below>
      ) : null}
    </Group>
    <AmountWindow product={typing ? product : null} value={Number(line?.quantity ?? 0)} onSave={put} onClose={() => setTyping(false)} />
    </>
  );
}

export function ScanResult({ scanned, products, onRetry, onSearch }: {
  scanned: Scanned; products: readonly Product[] | undefined;
  onRetry: () => void;
  /** Код не помог — искать по названию. */
  onSearch: () => void;
}) {
  const colors = useThemeColors();
  const t = useT();
  const code = t(`Код ${scanned.code}`, `Kod ${scanned.code}`);

  if (scanned.kind === "found") {
    // Список мог обновиться, пока карточка на экране: остаток и цена — из свежего.
    return <Found product={products?.find(p => p.id === scanned.product.id) ?? scanned.product} />;
  }
  if (scanned.kind === "looking") {
    return (
      <Group testID="scan-looking">
        <Row lead={<View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={colors.brand.primary} /></View>} title={t("Ищу товар…", "Tovar qidirilmoqda…")} subtitle={code} />
      </Group>
    );
  }
  const missing = scanned.kind === "missing";
  return (
    <Group testID={missing ? "scan-missing" : "scan-failed"}>
      <Row
        lead={<IconTile icon={missing ? "help-circle" : "wifi-off"} tone={missing ? "amber" : "red"} />} subtitle={code}
        title={missing ? t("Такого товара нет", "Bunday tovar yo'q") : t("Не удалось проверить", "Tekshirib bo'lmadi")}
        note={missing ? undefined : { text: errorText(scanned.error), color: colors.text.secondary, lines: 3 }}
      />
      <Below>
        {missing ? null : <MiniButton icon="refresh-cw" height={44} grow label={t("Повторить", "Qayta urinish")} onPress={onRetry} />}
        <MiniButton tone="quiet" icon="search" height={44} grow label={t("Искать по названию", "Nomi bo'yicha qidirish")} onPress={onSearch} />
      </Below>
    </Group>
  );
}

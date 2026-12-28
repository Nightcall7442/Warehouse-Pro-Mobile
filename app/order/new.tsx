/**
 * Новый заказ — страница из трёх шагов: магазин, товары, проверка.
 *
 * Логика и черновик — в useNewOrder, шаги — в components/order/new. Шаг,
 * который уже известен, не спрашивается: с карточки магазина заказ начинается
 * сразу с товаров, из корзины каталога — с магазина, а за ним сразу проверка.
 */
import React from "react";
import { View } from "react-native";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { CheckStep } from "../../src/components/order/new/CheckStep";
import { GoodsStep } from "../../src/components/order/new/GoodsStep";
import { ShopStep } from "../../src/components/order/new/ShopStep";
import { StepLayer } from "../../src/components/kit/StepLayer";
import { useNewOrder } from "../../src/hooks/useNewOrder";
import { useThemeColors } from "../../src/store/theme";

export default function NewOrderScreen() {
  const colors = useThemeColors();
  const order = useNewOrder();
  const { steps, dir, shop, pickShop, addShop, adding, back } = order;
  return (
    // Комментарий и поиск не должны прятаться под клавиатурой.
    <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
      <View style={{ flex: 1 }}>
        {steps.map((step, i) => {
          const top = i === steps.length - 1;
          return (
            <StepLayer key={step} testID={`order-${step}`} top={top} dir={dir}>
              {step === "shop" ? <ShopStep picked={shop?.id} adding={adding} onPick={pickShop} onAdd={addShop} onBack={back} />
                : step === "goods" ? <GoodsStep order={order} top={top} />
                : <CheckStep order={order} />}
            </StepLayer>
          );
        })}
      </View>
    </KeyboardSpace>
  );
}

/**
 * Продажа с машины — страница из трёх шагов: магазин, товар, деньги.
 *
 * Логика — в useVanSaleForm, шаги — в components/van. Список товаров, камера и
 * набор количества те же, что у нового заказа; GoodsPlace меняет в них слова.
 */
import React from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { GoodsPlace } from "../../src/components/goods/goods-place";
import { KeyboardSpace } from "../../src/components/KeyboardSpace";
import { StepLayer } from "../../src/components/kit/StepLayer";
import { VanGoodsStep } from "../../src/components/van/VanGoodsStep";
import { VanMoneyStep } from "../../src/components/van/VanMoneyStep";
import { VanShopStep } from "../../src/components/van/VanShopStep";
import { useVanSaleForm } from "../../src/hooks/useVanSaleForm";
import { useThemeColors } from "../../src/store/theme";

export default function VanSellScreen() {
  const colors = useThemeColors();
  const { vanId } = useLocalSearchParams<{ vanId: string }>();
  const sale = useVanSaleForm(Number(vanId));
  const { steps, dir } = sale;
  return (
    <GoodsPlace value="van">
      <KeyboardSpace style={{ backgroundColor: colors.bg.primary }}>
        <View style={{ flex: 1 }}>
          {steps.map((step, i) => {
            const top = i === steps.length - 1;
            return (
              <StepLayer key={step} testID={`van-${step}`} top={top} dir={dir}>
                {step === "shop" ? <VanShopStep picked={sale.shop?.id} onPick={sale.pickShop} onBack={sale.back} />
                  : step === "goods" ? <VanGoodsStep sale={sale} top={top} />
                  : <VanMoneyStep sale={sale} />}
              </StepLayer>
            );
          })}
        </View>
      </KeyboardSpace>
    </GoodsPlace>
  );
}

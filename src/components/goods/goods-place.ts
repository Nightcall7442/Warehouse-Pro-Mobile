/**
 * Где лежит товар и куда его набирают: со склада — в заказ, из машины — в продажу.
 *
 * Список, плитка, камера и окно количества у них одни; разные только эти слова.
 * «На складе только 3» водитель у прилавка прочитал бы как чужую беду.
 */
import { createContext, useContext } from "react";
import { useT } from "../../i18n";

export const GoodsPlace = createContext<"stock" | "van">("stock");

export function usePlaceWords() {
  const t = useT();
  const van = useContext(GoodsPlace) === "van";
  if (van) {
    return {
      van,
      // В кузове товар есть, а отдать нельзя — только если вышел срок.
      none: t("Просрочено", "Muddati o'tgan"), noneShort: t("Просрочено", "Muddati o'tgan"),
      left: (much: string) => t(`В машине ${much}`, `Mashinada ${much}`),
      only: (much: string) => t(`В машине только ${much}`, `Mashinada faqat ${much}`),
      noMore: t("Больше в машине нет", "Mashinada boshqa yo'q"),
      taken: (much: string) => t(`Набрано ${much}`, `Tanlandi ${much}`),
      add: t("Добавить", "Qo'shish"), drop: t("Убрать", "Olib tashlash"),
      empty: t("Машина пуста", "Mashina bo'sh"), emptyWhy: t("Загрузку проводит склад", "Yuklashni ombor o'tkazadi"),
    };
  }
  return {
    van,
    none: t("Нет на складе", "Omborda yo'q"), noneShort: t("Нет", "Yo'q"),
    left: (much: string) => t(`На складе ${much}`, `Omborda ${much}`),
    only: (much: string) => t(`На складе только ${much}`, `Omborda faqat ${much}`),
    noMore: t("Больше на складе нет", "Omborda boshqa yo'q"),
    taken: (much: string) => t(`В заказе ${much}`, `Buyurtmada ${much}`),
    add: t("В заказ", "Buyurtmaga"), drop: t("Убрать из заказа", "Buyurtmadan olib tashlash"),
    empty: t("Каталог пуст", "Katalog bo'sh"), emptyWhy: t("Товары появятся, когда их заведут на складе", "Mahsulotlar omborga kiritilgach paydo bo'ladi"),
  };
}

/** «На складе 5 шт» посреди фразы. */
export const inPhrase = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);

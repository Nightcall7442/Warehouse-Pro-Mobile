import { useDeferredValue, useMemo, useState } from "react";
import type { Product } from "../api";
import type { FilterChip } from "../components/kit/Segmented";
import { useT } from "../i18n";
import { ALL_GOODS, SELL_FIRST, goodsCategories, pickGoods, prepareGoods } from "../lib/goods";
import { useThemeColors } from "../store/theme";
import { useToday } from "./useToday";

const NOTHING: Product[] = [];

/** Поиск и категории по каталогу, который уже в телефоне: без запросов и без связи. */
export function useGoodsFilter(products: readonly Product[] | undefined) {
  const t = useT();
  const warning = useThemeColors().status.warning;
  const today = useToday();
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState<string>(ALL_GOODS);
  // Набор букв не ждёт, пока пересчитается сетка: телефон послабее на этом заикался.
  const wanted = useDeferredValue(search);

  const goods = useMemo(() => prepareGoods(products ?? NOTHING, today), [products, today]);
  const chips = useMemo(() => {
    const urgent = goods.reduce((n, g) => n + (g.sellFirst ? 1 : 0), 0);
    const list: FilterChip<string>[] = [{ key: ALL_GOODS, label: t("Все", "Hammasi") }];
    if (urgent) list.push({ key: SELL_FIRST, label: t(`Продать первым · ${urgent}`, `Birinchi sotish · ${urgent}`), color: warning });
    return [...list, ...goodsCategories(goods)];
  }, [goods, t, warning]);

  // Каталог обновился, и выбранной категории больше нет — нажатый чип не прячет весь список.
  const on = chips.some(c => c.key === chip) ? chip : ALL_GOODS;
  const rows = useMemo(() => pickGoods(goods, wanted, on), [goods, wanted, on]);
  // asked — всё, что выбрал сам человек. Буквы и список по ним приходят порознь — в нём оба.
  return { search, setSearch, chip: on, setChip, chips, rows, asked: [on, search, wanted].join("\n"), narrowed: !!search.trim() || on !== ALL_GOODS };
}

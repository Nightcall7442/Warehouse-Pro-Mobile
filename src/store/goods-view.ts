import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Плитка с крупным фото или плотный список — выбор человека, один на каталог и заказ. */
export type GoodsView = "tiles" | "rows";

const KEY = "goods_view";

export const useGoodsView = create<{ view: GoodsView; turn: () => void }>((set, get) => ({
  view: "tiles",
  turn: () => {
    const view = get().view === "tiles" ? "rows" : "tiles";
    set({ view });
    void AsyncStorage.setItem(KEY, view).catch(() => {});
  },
}));

void AsyncStorage.getItem(KEY).then(kept => { if (kept === "rows") useGoodsView.setState({ view: "rows" }); }).catch(() => {});

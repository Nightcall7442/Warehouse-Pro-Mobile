/**
 * Черновик пишется сам (hooks/useAutoDraft): через две секунды после правки и
 * сразу, если экран закрыли или приложение свернули.
 */
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react";
import { useAutoDraft } from "../hooks/useAutoDraft";
import { clearUserDraft, loadUserDraft, orderDraftSlot, ownOrderDrafts, saveUserDraft, sweepDrafts, visitDraftSlot, type DraftSlot } from "../lib/user-draft";

type Work = { text: string };
const SHOP5 = orderDraftSlot(1, 5) as DraftSlot;
const SHOP6 = orderDraftSlot(1, 6) as DraftSlot;
const keys = async () => [...await AsyncStorage.getAllKeys()].sort();
const text = async (slot: DraftSlot) => (await loadUserDraft<Work>(slot))?.text;
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let toBack: (s: string) => void = () => {};
let app: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  app = jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (s: string) => void) => { toBack = fn; return { remove: () => {} }; }) as never);
});
afterEach(() => { app.mockRestore(); jest.useRealTimers(); });

const mount = (props: { slot?: DraftSlot; draft: Work | null; touched?: boolean }, onKept = jest.fn()) => {
  const hook = renderHook(({ slot = SHOP5, draft, touched = true }: typeof props) => useAutoDraft(slot, draft, touched, onKept), { initialProps: props });
  return { ...hook, onKept };
};

it("пишется через две секунды тишины, а не на каждую букву", async () => {
  const { rerender } = mount({ draft: { text: "а" } });
  await tick(1_500);
  rerender({ draft: { text: "аб" } });
  await tick(1_500);
  expect(await keys()).toEqual([]);
  await tick(600);
  expect(await text(SHOP5)).toBe("аб");
});

it("ушли с экрана раньше — записано последнее, и человеку сказано", async () => {
  const { unmount, onKept } = mount({ draft: { text: "последнее" } });
  unmount();
  await tick(1);
  expect(await text(SHOP5)).toBe("последнее");
  expect(onKept).toHaveBeenCalledTimes(1);
});

it("свернули приложение (открылась камера) — записано сразу: вернуться ему могут не дать", async () => {
  mount({ draft: { text: "перед камерой" } });
  act(() => toBack("background"));
  await tick(1);
  expect(await text(SHOP5)).toBe("перед камерой");
});

it("человек ничего не тронул — начатый этим заходом черновик убран, и молча", async () => {
  const { unmount, onKept } = mount({ draft: { text: "из корзины" }, touched: false });
  await tick(2_100);
  expect(await keys()).toEqual([SHOP5.key]);
  unmount();
  await tick(1);
  expect(await keys()).toEqual([]);
  expect(onKept).not.toHaveBeenCalled();
});

it("магазин сменили — черновик переехал с ним, а не остался вторым", async () => {
  const { rerender } = mount({ slot: SHOP5, draft: { text: "для пятого" } });
  await tick(2_100);
  rerender({ slot: SHOP6, draft: { text: "для шестого" } });
  await tick(2_100);
  expect(await keys()).toEqual([SHOP6.key]);
});

it("отправлено — стёрт и больше не пишется; отказ сервера — пишется снова", async () => {
  const { result, rerender, unmount, onKept } = mount({ draft: { text: "заказ" } });
  await tick(2_100);
  act(() => result.current.sent());
  rerender({ draft: { text: "заказ, ещё раз отрисованный" } });
  await tick(3_000);
  expect(await keys()).toEqual([]);
  act(() => result.current.back());
  await tick(1);
  expect(await text(SHOP5)).toBe("заказ, ещё раз отрисованный");
  act(() => result.current.sent());
  unmount();
  await tick(1);
  expect(await keys()).toEqual([]);
  expect(onKept).not.toHaveBeenCalled();
});

it("продолжили черновик другого места и сразу отправили — на прежнем месте он не остался", async () => {
  await saveUserDraft(SHOP6, { text: "отложенный" });
  const { result } = mount({ slot: SHOP5, draft: { text: "отложенный" } });
  act(() => result.current.continued(SHOP6));
  act(() => result.current.sent());
  await tick(1);
  expect(await keys()).toEqual([]);
});

describe("черновики заказов на диске", () => {
  const put = (key: string, over: object) => AsyncStorage.setItem(key, JSON.stringify({ text: key, savedAt: Date.now(), ...over }));

  it("свои — свежие первыми; чужие, вчерашние и испорченные не предлагаются", async () => {
    await put("order_draft:1:5", { savedAt: Date.now() - 60_000 });
    await put("order_draft:1:6", {});
    await put("order_draft:1", { savedAt: Date.now() - 120_000 });
    await put("order_draft:2:5", {});
    await put("order_draft:12:5", {});
    await put("order_draft:1:7", { savedAt: Date.now() - 25 * 3_600_000 });
    await AsyncStorage.setItem("order_draft:1:8", "не json");
    expect((await ownOrderDrafts<Work>(1)).map(d => d.slot.key)).toEqual(["order_draft:1:6", "order_draft:1:5", "order_draft:1"]);
    expect(await ownOrderDrafts(null)).toEqual([]);
  });

  it("конец сессии: ничьи и просроченные стёрты, свежие каждого остаются ему", async () => {
    await put("order_draft", {});
    await put("visit_draft_31", {});
    await put("visit_draft_1_31", {});
    await put("order_draft:2:5", {});
    await put("order_draft:1:7", { savedAt: Date.now() - 25 * 3_600_000 });
    await sweepDrafts();
    expect(await keys()).toEqual(["order_draft:2:5", "visit_draft_1_31"]);
  });

  it("без человека черновика нет", async () => {
    expect(orderDraftSlot(null, 5)).toBeNull();
    expect(visitDraftSlot(undefined, "31")).toBeNull();
    expect(await saveUserDraft(null, { text: "?" })).toBe(false);
    await clearUserDraft(null);
    expect(await keys()).toEqual([]);
  });
});

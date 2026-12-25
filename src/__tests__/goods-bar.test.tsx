/**
 * Кнопки товара не прячутся под плашкой «1 товар → Далее».
 *
 * ── Что было ──────────────────────────────────────────────────────────
 *
 * На телефоне 360×800 при открытой клавиатуре между поиском и плашкой
 * оставалось меньше высоты карточки. Плашка выезжала с первым «+» прямо на
 * «− 1 +»: ни второго ящика, ни числа. У следующего товара под ней стоял уже
 * сам «В заказ». Показал обход заказов на Android 10.
 *
 * Раскладки в jsdom нет: где стоят список и кнопки, говорит двойник.
 *
 * Нарочные поломки: не звать keep в AmountControl; звать его сразу по нажатию,
 * не дожидаясь нового числа на экране; сдвигать список всегда;
 * оставить ряд категорий при поиске; не слушать клавиатуру; плашка сразу
 * нажимается — на каждую падает своя проверка.
 */
const mockListeners: Record<string, () => void> = {};
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
jest.mock("../components/SecureImage", () => ({ SecureImage: () => null }));
jest.mock("../lib/pick-photo", () => ({ allowCamera: jest.fn(async () => true) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }) }));

import React, { useState } from "react";
import { FlatList, Keyboard, Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Product } from "../api";
import { BottomBar } from "../components/kit/BottomBar";
import { GoodsPicker } from "../components/order/GoodsPicker";
import { settle } from "../__mocks__/screen-doubles";

const UI = jest.requireActual<{ measureInWindow: (node: HTMLElement, then: (...box: number[]) => void) => void }>("react-native-web/dist/cjs/exports/UIManager");
const measure = jest.spyOn(UI, "measureInWindow");
const scroll = jest.spyOn(FlatList.prototype, "scrollToOffset").mockImplementation(() => {});
jest.spyOn(Keyboard, "addListener").mockImplementation(((name: string, heard: () => void) => { mockListeners[name] = heard; return { remove: () => { delete mockListeners[name]; } }; }) as never);

const good = (id: number, name: string, category: string) => ({ id, name, code: `K${id}`, barcode: null, category, unitPrice: "3000.00", basePrice: "3000.00", unit: "pcs", available: "40.000" }) as unknown as Product;
const GOODS = [good(1, "Вода", "Напитки"), good(2, "Сок", "Напитки"), good(3, "Чай", "Бакалея")];

function Picker({ taken, slow }: { taken?: number; /** Через сколько после нажатия новое число появится на экране. */ slow?: number }) {
  const [values, setValues] = useState(new Map<number, number>(taken ? [[taken, 1]] : []));
  const show = (p: Product, n: number) => setValues(was => new Map(was).set(p.id, n));
  const put = (p: Product, n: number) => { if (slow) setTimeout(() => show(p, n), slow); else show(p, n); };
  return (
    <GoodsPicker title="Лавка" subtitle="Новый заказ" top products={GOODS} query={{ isError: false, isFetching: false, error: null, refetch: jest.fn() }}
      values={values} count={values.size} total={3000} action="Далее" onBack={jest.fn()} onDone={jest.fn()} onPut={put} onBump={(p, by) => put(p, (values.get(p.id) ?? 0) + by)} />
  );
}

/** Список занимает 130…503, низ «− 1 +» — на bottom. Плашка с воздухом над ней — последние 136. */
const stands = (bottom: number) => measure.mockImplementation((node, then) => (/^stepper-/.test(node.getAttribute("data-testid") ?? "") ? then(26, bottom - 44, 138, 44) : then(0, 130, 360, 373)));
const plus = async (id: number) => { fireEvent.click(screen.getByTestId(`add-${id}`)); await settle(120); };
const search = (text: string) => fireEvent.change(screen.getByTestId("picker-search"), { target: { value: text } });
const barFloor = () => (screen.getByTestId("picker-summary").parentElement as HTMLElement).style.bottom;

beforeEach(() => { scroll.mockClear(); stands(300); });

it("плашка накрыла «− 1 +» — список подвигается ровно на столько", async () => {
  render(<Picker />);
  stands(450);
  await plus(1);
  // 503 − 136 = 367: выше плашки с воздухом над ней; низ кнопок стоял на 450.
  expect(scroll.mock.calls).toEqual([[{ offset: 83, animated: true }]]);
});

it("медленный телефон: «− 1 +» появились не сразу — список всё равно подвигается", async () => {
  render(<Picker slow={200} />);
  stands(450);
  await plus(1);
  expect(scroll).not.toHaveBeenCalled();
  // Число дошло до экрана, и только потом смотрим, накрыло ли его.
  await settle(150);
  await settle(120);
  expect(scroll.mock.calls).toEqual([[{ offset: 83, animated: true }]]);
});

it("не накрыла — список под пальцем стоит на месте", async () => {
  render(<Picker />);
  stands(367 + 12);
  await plus(1);
  expect(scroll).not.toHaveBeenCalled();
});

it("ищут словом — ряд категорий уступает место, выбранная категория остаётся на виду", async () => {
  render(<Picker />);
  const chips = () => screen.queryByTestId("picker-chip");
  expect(chips()).not.toBeNull();
  search("во");
  await settle();
  expect(chips()).toBeNull();
  search("");
  await settle();
  fireEvent.click(screen.getByText("Бакалея"));
  search("нет такого");
  await settle();
  expect(chips()).not.toBeNull();
  // Совет про категорию — только когда она выбрана.
  expect(screen.getByText("Попробуйте другое слово или категорию")).toBeTruthy();
  fireEvent.click(screen.getByText("Все"));
  await settle();
  expect(screen.getByText("Попробуйте другое слово")).toBeTruthy();
});

it("над клавиатурой плашка стоит вплотную: системной полосы под ней уже нет", () => {
  render(<Picker taken={1} />);
  const without = parseFloat(barFloor());
  act(() => mockListeners.keyboardDidShow?.());
  act(() => mockListeners.keyboardWillShow?.());
  expect(barFloor()).toBe("12px");
  expect(without).toBeGreaterThan(48);
  act(() => mockListeners.keyboardDidHide?.());
  act(() => mockListeners.keyboardWillHide?.());
  expect(parseFloat(barFloor())).toBe(without);
});

it("полоса с главной кнопкой — тоже вплотную к клавиатуре", () => {
  render(<BottomBar testID="bar"><Text>Создать магазин</Text></BottomBar>);
  const gap = () => getComputedStyle(screen.getByTestId("bar")).paddingBottom;
  const without = parseFloat(gap());
  expect(without).toBeGreaterThan(48);
  act(() => mockListeners.keyboardDidShow?.());
  act(() => mockListeners.keyboardWillShow?.());
  expect(gap()).toBe("12px");
  act(() => mockListeners.keyboardDidHide?.());
  act(() => mockListeners.keyboardWillHide?.());
  expect(parseFloat(gap())).toBe(without);
});

it("первый миг плашка не нажимается: быстрое второе «+» не уводит в «Далее»", async () => {
  render(<Picker />);
  fireEvent.click(screen.getByTestId("add-1"));
  const bar = () => getComputedStyle(screen.getByTestId("picker-summary")).pointerEvents;
  expect(bar()).toBe("none");
  await settle(450);
  expect(bar()).not.toBe("none");
});

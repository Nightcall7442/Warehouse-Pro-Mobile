/**
 * Карточка заказа: где он и на сколько, кнопки только те, что сработают,
 * загруженное не прячется.
 *
 * Нарочные поломки: показать курьеру действия — падает «курьер только читает»;
 * нарисовать удержанному путь — «ждёт офиса»; посчитать «осталось» без
 * возвратов — «чек»; спрятать заказ при обрыве — «обновить не удалось»; ждать
 * состав, прежде чем показать известное, — «сразу из списка»; убрать охрану
 * черновика — «набранное сообщение».
 */
const mockRouter = { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: "7" }),
  useFocusEffect: (cb: () => void | (() => void)) => { const { useEffect } = require("react"); useEffect(() => cb(), [cb]); },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("../lib/outside", () => ({ callPhone: jest.fn(), openMap: jest.fn() }));
jest.mock("../api", () => {
  const fns: Record<string, jest.Mock> = {};
  return new Proxy(fns, { get(target, name: string) { if (name === "__esModule") return true; return (target[name] ??= jest.fn(async () => [])); } });
});

import React from "react";
import { Share } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePreventRemove } from "expo-router/react-navigation";
import OrderDetailScreen from "../../app/order/[id]";
import { flat, settle, signIn } from "../__mocks__/screen-doubles";
import { useLangStore } from "../i18n";
import { callPhone, openMap } from "../lib/outside";
import { useToastStore } from "../store/toast";

const api = require("../api") as Record<string, jest.Mock>;
const refusal = (text: string) => Object.assign(new Error(text), { serverRejected: true, forHumans: true });
const TEA = { id: 11, productId: 3, productName: "Чай", quantity: "2.00", unitPrice: "500000.00", subtotal: "1000000.00", unit: "pcs" };
const order = (over: object = {}) => ({
  id: 7, orderNumber: "ЗК-7", status: "new", total: "950000.00", subtotal: "1000000.00", discount: "50000.00", createdAt: "2026-12-24T06:00:00.000Z", notes: "Вход со двора", holdReason: null,
  shop: { id: 1, name: "Барака", address: "Навоий, 21", city: "Урганч", phone: "+998 91 555 10 00", debt: "192000.00", gpsLat: "41.55", gpsLng: "60.63" }, agent: { id: 5, name: "Рустам", phone: "+998 90 105 22 35" },
  items: [TEA], ...over,
});
let client: QueryClient;
const show = (role: string) => {
  signIn(role);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return () => render(<QueryClientProvider client={client}><OrderDetailScreen /></QueryClientProvider>);
};
const open = async (role: string, over: object = {}) => {
  api.getOrderById.mockResolvedValue(order(over));
  const page = show(role)();
  await screen.findByText("Чай");
  return page;
};
const said = () => useToastStore.getState().toast?.message ?? "";
const guarded = () => (usePreventRemove as jest.Mock).mock.calls.at(-1)?.[0];
const plate = () => flat(screen.getByTestId("order-plate"));
const receipt = () => flat(screen.getByTestId("order-receipt"));

beforeEach(() => {
  useLangStore.setState({ lang: "ru" });
  useToastStore.setState({ toast: null });
  for (const fn of ["getOrderById", "getOrderComments", "addOrderComment", "getRepeatDraft"]) api[fn].mockReset();
  api.addOrderComment.mockResolvedValue(undefined);
  api.getOrderComments.mockResolvedValue([]);
  for (const fn of [callPhone, openMap] as jest.Mock[]) fn.mockClear();
  mockRouter.push.mockClear();
});

describe("кому что можно", () => {
  it("курьер только читает: сервер откажет ему в правке, отмене, сроке и переписке", async () => {
    await open("courier", { status: "shipped" });
    for (const id of ["order-change", "order-cancel", "order-repeat", "order-comment", "promise-open", "order-delete"]) expect(screen.queryByTestId(id)).toBeNull();
    // Переписку курьеру не отдают и на чтение — отказ стоял бы на экране.
    expect(api.getOrderComments).not.toHaveBeenCalled();
    // Карточку магазина и его долг — тоже: строка не нажимается, долга в ней нет.
    fireEvent.click(screen.getByText("Барака"));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(flat(screen.getByTestId("order-shop"))).not.toContain("Долг");
  });

  it("зато курьеру — позвонить в магазин, доехать до него и найти агента", async () => {
    await open("courier", { status: "shipped" });
    fireEvent.click(screen.getByText("Позвонить"));
    expect(callPhone).toHaveBeenLastCalledWith("+998 91 555 10 00");
    fireEvent.click(screen.getByText("Маршрут"));
    expect((openMap as jest.Mock).mock.calls[0][0]).toContain("41.55");
    fireEvent.click(screen.getByText("Рустам"));
    expect(callPhone).toHaveBeenLastCalledWith("+998 90 105 22 35");
  });

  it("агент правит, повторяет, отменяет, переносит и пишет", async () => {
    await open("agent");
    for (const id of ["order-change", "order-repeat", "order-cancel", "order-comment"]) expect(screen.getByTestId(id)).toBeTruthy();
    // Дни и часы — по нажатию: срок переносят редко, а два ряда кнопок стояли над товарами всегда.
    expect(screen.queryByLabelText(/^День доставки/)).toBeNull();
    fireEvent.click(screen.getByTestId("promise-open"));
    expect(screen.getAllByLabelText(/^День доставки/).length).toBeGreaterThan(5);
    fireEvent.click(screen.getByText("Барака"));
    expect(mockRouter.push).toHaveBeenCalledWith("/shop/1");
    expect(flat(screen.getByTestId("order-shop"))).toContain("Долг192000сум");
    await settle();
  });

  it("свой заказ: себе не звонят", async () => {
    await open("agent", { agent: { id: 1, name: "Тест Тестов", phone: "+998 90 000 00 00" } });
    fireEvent.click(screen.getByText("Тест Тестов"));
    expect(callPhone).not.toHaveBeenCalled();
    await settle();
  });

  it("поделиться — номером, магазином, суммой и состоянием словами", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    await open("agent", { shopName: "Барака" });
    fireEvent.click(screen.getByTestId("order-share"));
    expect((share.mock.calls[0][0] as { message: string }).message.replace(/[^\S\n]/g, " ")).toBe("Заказ ЗК-7\nМагазин: Барака\nСумма: 950 000 сум\nСтатус: Новый");
    share.mockRestore();
    await settle();
  });

  it("доставленный не правят: сказано почему, осталось «Повторить»", async () => {
    await open("agent", { status: "delivered" });
    for (const id of ["order-change", "order-cancel", "promise-open", "order-delete"]) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.getByTestId("order-repeat")).toBeTruthy();
    expect(screen.getByText(/^Состав менять нельзя/)).toBeTruthy();
    await settle();
  });
});

describe("где заказ", () => {
  it.each([
    ["new", {}, "Шаг 1 из 4", "Новый", "Дальше — сборка на складе"],
    ["processing", {}, "Шаг 2 из 4", "В обработке", "Собирают на складе, дальше — доставка"],
    ["shipped", { courier: { id: 21, name: "Жамшид" } }, "Шаг 3 из 4", "Отгружен", "Везёт Жамшид"],
    ["shipped", {}, "Шаг 3 из 4", "Отгружен", "В пути к магазину"],
    ["delivered", { deliveredAt: "2026-12-23T10:00:00.000Z" }, "Шаг 4 из 4", "Доставлен", "Довезли 23 декабря 2026"],
  ])("%s: %j", async (status, over, step, word, next) => {
    await open("agent", { status, ...over });
    expect(screen.getByLabelText(step)).toBe(screen.getByTestId("order-stages"));
    expect(plate()).toContain(word.replace(/\s/g, ""));
    expect(screen.getByTestId("order-stage").textContent).toContain(next);
    await settle();
  });

  it("ждёт офиса: пути ещё нет, причина названа, обещать агенту нечего", async () => {
    const held = { status: "pending", holdReason: "Скидка 12% выше порога 10% для полевых сотрудников" };
    const { unmount } = await open("agent", held);
    expect(screen.queryByTestId("order-stages")).toBeNull();
    expect(plate()).toContain("Ждётофиса");
    expect(screen.getByTestId("order-hold").textContent).toBe(held.holdReason);
    expect(plate()).toContain("срокдоставкинеобещайте");
    unmount();
    // Тому, кто решает, это не говорят — ему дают кнопки.
    await open("ceo", held);
    expect(plate()).not.toContain("необещайте");
    expect(screen.getByTestId("order-approve")).toBeTruthy();
    await settle();
  });

  it("отменённый никуда не едет", async () => {
    await open("agent", { status: "cancelled" });
    expect(screen.queryByTestId("order-stages")).toBeNull();
    expect(plate()).toContain("Заказневыполняется");
    expect(screen.queryByText(/^Состав менять нельзя/)).toBeNull();
    await settle();
  });
});

describe("чек", () => {
  it("скидка, оплата и возврат — и сколько осталось", async () => {
    await open("agent", { status: "delivered", paidTotal: "500000.00", returnedTotal: "150000.00" });
    expect(receipt()).toBe("Сумматоваров1000000сумСкидка5%−50000сумИтого950000сумОплачено−500000сумВернулитоваром−150000сумОсталосьоплатить300000сум");
    await settle();
  });

  it("оплачен полностью — словами, а не «осталось 0»", async () => {
    await open("agent", { status: "delivered", discount: "0.00", total: "1000000.00", paidTotal: "1000000.00", returnedTotal: "0.00" });
    expect(receipt()).toBe("Итого1000000сумОплачено−1000000сумОплаченполностью0сум");
    await settle();
  });

  it("старый сервер возвратов не шлёт — «осталось» не считаем: оно просило бы деньги за возвращённое", async () => {
    await open("agent", { status: "delivered", paidTotal: "500000.00" });
    expect(receipt()).toContain("Оплачено−500000сум");
    expect(receipt()).not.toContain("Осталось");
    await settle();
  });

  it.each(["cancelled", "returned"])("%s: платить уже не за что", async (status) => {
    await open("agent", { status, paidTotal: "500000.00", returnedTotal: "0.00" });
    expect(receipt()).not.toContain("Осталось");
    await settle();
  });

  it("отдали не всё: сколько заказали, сколько отдали и почему", async () => {
    await open("agent", { status: "delivered", items: [{ ...TEA, deliveredQuantity: "1.50", subtotal: "750000.00", returnReason: "Помята упаковка" }] });
    const line = flat(screen.getByTestId("order-item-11"));
    expect(line).toBe("Чай2шт750000сумОтдано:1,5шт×500000сумПомятаупаковка");
    await settle();
  });

  it("причина, выбранная курьером, — словами, а не кодом с сервера", async () => {
    await open("agent", { status: "delivered", items: [{ ...TEA, deliveredQuantity: "1.50", subtotal: "750000.00", returnReason: "damaged" }] });
    expect(flat(screen.getByTestId("order-item-11"))).toMatch(/Товариспорчен$/);
    await settle();
  });
});

describe("сразу из списка", () => {
  const row = { id: 7, orderNumber: "ЗК-7", status: "new", total: "950000.00", createdAt: "2026-12-24T06:00:00.000Z", shopId: 1, shopName: "Барака" };

  it("номер, сумма и магазин — ещё до ответа; править можно, когда состав доехал", async () => {
    let answer: (o: unknown) => void = () => {};
    api.getOrderById.mockReturnValue(new Promise(r => { answer = r; }));
    const page = show("agent");
    client.setQueryData(["myOrders"], [{ ...row, id: 6 }, row]);
    page();
    expect(screen.getByText("Заказ ЗК-7")).toBeTruthy();
    expect(plate()).toContain("950000сум");
    expect(screen.getByText("Барака")).toBeTruthy();
    fireEvent.click(screen.getByTestId("order-change"));
    expect(said()).toBe("Заказ ещё загружается");
    expect(screen.queryByTestId("order-edit")).toBeNull();
    await act(async () => { answer(order()); });
    expect(await screen.findByText("Чай")).toBeTruthy();
    fireEvent.click(screen.getByTestId("order-change"));
    expect(await screen.findByTestId("order-edit")).toBeTruthy();
    await settle();
  });

  it.each([
    ["лента компании страницами", ["companyOrders", {}], { pages: [{ data: [], total: 1 }, { data: [row], total: 1 }] }],
    ["заказы магазина", ["shopOrders", 1], { data: [row], total: 1 }],
  ])("%s", (_name, key, list) => {
    api.getOrderById.mockReturnValue(new Promise(() => {}));
    const page = show("operator");
    client.setQueryData(key as string[], list);
    page();
    expect(screen.getByText("Заказ ЗК-7")).toBeTruthy();
  });

  it("связи нет: известное на экране, состав можно спросить ещё раз", async () => {
    api.getOrderById.mockRejectedValue(new Error("Network Error"));
    const page = show("agent");
    client.setQueryData(["myOrders"], [row]);
    page();
    expect(await screen.findByText("Состав не загрузился")).toBeTruthy();
    expect(plate()).toContain("950000сум");
    fireEvent.click(screen.getByTestId("order-change"));
    expect(said()).toContain("Нет связи");
    api.getOrderById.mockResolvedValue(order());
    // «Повторить» — ещё и кнопка повтора заказа, поэтому берём ту, что под словами об обрыве.
    fireEvent.click(screen.getAllByText("Повторить").at(-1)!);
    expect(await screen.findByText("Чай")).toBeTruthy();
    await settle();
  });

  it("ничего не известно и связи нет — это про связь, а не «заказ не найден»", async () => {
    api.getOrderById.mockRejectedValue(new Error("Network Error"));
    show("agent")();
    expect(await screen.findByText("Заказ не загрузился")).toBeTruthy();
    expect(screen.queryByText("Заказ не найден")).toBeNull();
  });
});

describe("загруженное не прячется", () => {
  it("обновить не удалось — заказ на экране, и сказано, что он не свежий", async () => {
    const { container } = await open("agent");
    api.getOrderById.mockRejectedValue(new Error("Network Error"));
    await act(async () => { await client.refetchQueries({ queryKey: ["order", "7"] }); });
    expect(await screen.findByTestId("stale-note")).toBeTruthy();
    expect(flat(container)).toContain("Чай");
    expect(screen.queryByText("Заказ не загрузился")).toBeNull();
  });

  it("сервер отказал — заказа у человека больше нет, и карточки тоже", async () => {
    await open("agent");
    api.getOrderById.mockRejectedValue(refusal("Заказ не найден"));
    await act(async () => { await client.refetchQueries({ queryKey: ["order", "7"] }); });
    expect(await screen.findByText("Заказ не найден")).toBeTruthy();
    expect(screen.queryByText("Чай")).toBeNull();
  });
});

describe("что было с заказом", () => {
  it("не довезли: причина, кто и когда", async () => {
    await open("agent", { deliveryFailures: [{ id: 2, at: "2026-12-23T09:30:00.000Z", reason: "Магазин закрыт", courierName: "Санжар" }, { id: 1, at: "2026-12-22T09:30:00.000Z", reason: null, courierName: null }] });
    const block = flat(screen.getByTestId("order-failures"));
    expect(block).toContain("Недовезли:Магазинзакрыт23декабря");
    expect(block).toContain("Санжар");
    expect(block).toMatch(/Недовезли22декабря,\d\d:\d\d$/);
    await settle();
  });

  it("вернули весь заказ: почему, когда и кто возил — один раз, а не у каждого товара", async () => {
    await open("agent", { status: "returned", deliveryResult: "returned", deliveredAt: "2026-12-23T09:30:00.000Z", courier: { id: 9, name: "Санжар" }, items: [{ ...TEA, returnReason: "changed_mind" }] });
    expect(flat(screen.getByTestId("order-failures"))).toMatch(/^Магазинвернулзаказ:Передумал23декабря.*Санжар$/);
    expect(flat(screen.getByTestId("order-item-11"))).not.toContain("Передумал");
    await settle();
  });

  it("слова курьера с доставки не теряются", async () => {
    await open("agent", { status: "delivered", notes: "До обеда", deliveryNotes: " Две мятые, заменим в пятницу " });
    expect(screen.getByText("Комментарий курьера")).toBeTruthy();
    expect(screen.getByText("Две мятые, заменим в пятницу")).toBeTruthy();
    expect(screen.getByText("До обеда")).toBeTruthy();
    await settle();
  });

  it("магазин с доставкой не согласился — видно и это", async () => {
    await open("agent", { status: "delivered", shopDisputedAt: "2026-12-23T12:00:00.000Z", shopDisputeNote: "Привезли меньше" });
    expect(flat(screen.getByTestId("order-failures"))).toContain("Магазиннесогласенсдоставкой:Привезлименьше");
    await settle();
  });

  it("набран без связи — видно, когда дошёл", async () => {
    await open("agent", { receivedAt: "2026-12-25T04:00:00.000Z" });
    expect(flat(screen.getByTestId("order-facts"))).toMatch(/Набранбезсвязи,дошёл25декабря2026,\d\d:\d\d/);
    await settle();
  });

  it("старый сервер полей не шлёт — лишних строк нет", async () => {
    await open("agent");
    expect(screen.queryByTestId("order-failures")).toBeNull();
    expect(flat(screen.getByTestId("order-facts"))).toBe("АгентРустам");
    await settle();
  });

  it("даты — на языке телефона", async () => {
    useLangStore.setState({ lang: "uz" });
    const { container } = await open("agent");
    expect(flat(container)).toContain("24-dekabr2026");
    await settle();
  });
});

describe("переписка", () => {
  it("набранное сообщение не пропадает от «назад», отправленное не держит", async () => {
    await open("agent");
    await settle();
    expect(guarded()).toBe(false);
    // Пробелы — не сообщение: ни держать на странице, ни отправлять их незачем.
    fireEvent.change(screen.getByTestId("order-comment"), { target: { value: "   " } });
    expect(guarded()).toBe(false);
    fireEvent.click(screen.getByLabelText("Отправить сообщение"));
    expect(api.addOrderComment).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("order-comment"), { target: { value: "Приеду после обеда " } });
    expect(guarded()).toBe(true);
    fireEvent.click(screen.getByLabelText("Отправить сообщение"));
    await waitFor(() => expect(api.addOrderComment).toHaveBeenCalledWith(7, "Приеду после обеда"));
    await waitFor(() => expect(guarded()).toBe(false));
  });

  it("не ушло — сказано почему, текст на месте", async () => {
    await open("agent");
    api.addOrderComment.mockRejectedValue(refusal("Заказ закрыт для переписки"));
    const field = screen.getByTestId("order-comment") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Приеду после обеда" } });
    fireEvent.click(screen.getByLabelText("Отправить сообщение"));
    await waitFor(() => expect(said()).toContain("Заказ закрыт для переписки"));
    expect(field.value).toBe("Приеду после обеда");
  });

  it("ответ виден под тем, на что отвечали", async () => {
    const at = "2026-12-24T06:30:00.000Z";
    api.getOrderComments.mockResolvedValue([{ id: 1, orderId: 7, userId: 4, content: "Когда привезти?", parentId: null, createdAt: at, userName: "Севара", replies: [{ id: 2, orderId: 7, userId: 5, content: "Завтра", parentId: 1, createdAt: at, userName: "Рустам" }] }]);
    await open("agent");
    await screen.findByText("Завтра");
    expect(flat(screen.getByTestId("order-comments"))).toMatch(/Севара.*Когдапривезти\?.*Рустам.*Завтра/);
  });
});

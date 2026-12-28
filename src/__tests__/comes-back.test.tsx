/**
 * Телефон закрыл приложение, пока человек говорил по телефону, — оно
 * открывается там же: та же страница, под ней прежние, «назад» ведёт по ним.
 *
 * Было: каждый звонок и каждый взгляд в навигатор возвращал на «Главную», и до
 * начатого заказа шли заново через список и карточку магазина.
 *
 * Корень, вкладки и роутер здесь настоящие (__mocks__/real-app): всё держится
 * на том, что прежние экраны ставятся до первой отрисовки.
 *
 * Нарочные поломки: не ждать useLastPlace в корне — падает «Главная не
 * мелькнула»; сменить номер корня в withPlace — она же (приложение запускается
 * дважды); не раздавать страницам номер (screenLayout) — «набранное»; не стирать
 * запись при возвращении — «закрылось в руках»; не смотреть, кто вошёл, —
 * «другой человек»; брать getRootState вместо getState — «открыли ссылкой»;
 * спрашивать о входе у отрисовки, а не у хранилища (whenKnown), — «окно
 * смахнули»; отдавать набранное и второй раз — «форму нарисовали заново».
 */
import { back, go, phoneCloses, startApp, starts, swipedAway, turnAway, wait, type Person } from "../__mocks__/real-app";
import React, { useState } from "react";
import { Text, TextInput } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { router, useLocalSearchParams } from "expo-router";
import { useBroughtBack, useWorkAtHand } from "../hooks/useWorkAtHand";
import { placeOf, withPlace } from "../lib/last-place";
import { recoverShot } from "../lib/lost-shot";
import { useOfflineStore } from "../store/offline";
import { useToastStore } from "../store/toast";

jest.mock("../lib/lost-shot", () => ({ recoverShot: jest.fn(async () => null) }));

const AGENT: Person = { id: 7, role: "agent" };
const KEY = "last_place";

/** Что рисовалось с запуска — по порядку. */
let drawn: string[] = [];
const page = (name: string) => function Page() {
  drawn.push(name);
  return <Text testID={name}>{JSON.stringify(useLocalSearchParams())}</Text>;
};
/** Страница, на которой набирают; «Отправить» — и она своё отработала. */
function Order() {
  drawn.push("заказ");
  const was = useBroughtBack<{ text: string }>();
  const [text, setText] = useState(was?.text ?? "");
  const [sending, setSending] = useState(false);
  useWorkAtHand(sending ? null : text ? { text } : undefined);
  return (
    <>
      <Text testID="заказ">{JSON.stringify(useLocalSearchParams())}</Text>
      <TextInput testID="поле" value={text} onChangeText={setText} />
      <Text testID="отправить" onPress={() => setSending(true)}>→</Text>
    </>
  );
}
/** Страница рисует свою форму заново: заказ на ней перечитали. */
function Door() {
  const [again, setAgain] = useState(0);
  return <><Text testID="заново" onPress={() => setAgain(n => n + 1)}>…</Text><Order key={again} /></>;
}
/** Анкета и отчёт: сколько раз открылись и с чем вернулись. */
const form = (name: string) => function Form() {
  drawn.push(name);
  const was = useBroughtBack();
  useWorkAtHand({ text: "набрано" });
  return <Text testID={name}>{JSON.stringify({ ...useLocalSearchParams(), ...(was ? { was: "да" } : {}) })}</Text>;
};
function Broken(): React.ReactElement { throw new Error("страница сломана"); }

const PAGES = {
  "(auth)/login": page("вход"), "(tabs)/index": page("главная"), "(tabs)/shops": page("магазины"), "(tabs)/orders": page("заказы"),
  "shop/[id]": page("магазин"), "shop/new": form("анкета"), "order/new": Order, "order/[id]": page("карточка"),
  "merchandiser/visit": form("отчёт"), "order/deliver": Door,
};
/** Что на экране: верхняя страница, а нет страниц — открытая вкладка (её значок залит). */
const top = () => ["отчёт", "анкета", "заказ", "карточка", "магазин", "вход"].find(name => screen.queryByTestId(name))
  ?? document.querySelector("[role=tab] ionicons:not([name$='-outline'])")?.closest("[role=tab]")?.getAttribute("aria-label");
const params = (name: string) => JSON.parse(screen.getByTestId(name).textContent ?? "null") as Record<string, string>;

async function open(person: Person | null = AGENT, pages: Record<string, React.ComponentType> = PAGES, location = "/") {
  drawn = [];
  await startApp(pages, person, location);
}
/** Свернули — и телефон закрыл приложение; к нему вернулись. */
async function closedByPhone(person: Person | null = AGENT) { await phoneCloses(); await open(person); }
/** Запись о месте — как её увидит следующий запуск. */
async function change(kept: (was: Record<string, unknown>) => object) {
  await phoneCloses();
  await AsyncStorage.setItem(KEY, JSON.stringify(kept(JSON.parse((await AsyncStorage.getItem(KEY))!))));
  await open();
}
/** «Магазины» → магазин → новый заказ: так агент ходит весь день. */
async function toOrder(text = "") {
  act(() => router.navigate("/shops" as never));
  await go("/shop/12?from=list");
  await go("/order/new?shopId=12&shopName=%D0%A5%D1%83%D0%BC%D0%BE");
  if (text) fireEvent.change(screen.getByTestId("поле"), { target: { value: text } });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  useToastStore.setState({ toast: null });
  useOfflineStore.setState({ orders: [], deliveryActions: [], shopIds: [] } as never);
});
afterEach(async () => { cleanup(); await turnAway(false); });

it("открывается та же страница, «Главная» не мелькнула, «назад» ведёт по прежним", async () => {
  await open();
  await toOrder();
  await closedByPhone();
  expect(top()).toBe("заказ");
  expect(params("заказ")).toEqual({ shopId: "12", shopName: "Хумо" });
  expect(drawn).not.toContain("главная");
  expect(starts).toHaveBeenCalledTimes(1);
  await back();
  expect(top()).toBe("магазин");
  expect(params("магазин")).toEqual({ id: "12", from: "list" });
  await back();
  expect(top()).toBe("Магазины");
  expect(drawn).not.toContain("главная");
  await back();
  expect(top()).toBe("Главная");
});

it("набранное на странице — на месте, и об этом сказано", async () => {
  await open();
  await toOrder("пять ящиков");
  expect(useToastStore.getState().toast).toBeNull();
  await closedByPhone();
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("пять ящиков");
  expect(useToastStore.getState().toast?.message).toContain("Всё набранное на месте");
  // И второй звонок подряд ничего не теряет.
  await closedByPhone();
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("пять ящиков");
});

it("вернулись и тут же снова звонок, страница ещё не нарисована — набранное не теряется", async () => {
  const place = { tabs: [{ name: "index" }, { name: "shops" }], pages: [{ name: "shop/[id]", params: { id: "12" } }, { name: "order/new", work: { text: "пять ящиков" } }] };
  expect(placeOf(withPlace({ routes: [{ key: "корень", name: "__root" }] }, place))).toEqual(place);
  // А стёрли набранное сами — прежнее не воскресает.
  await open();
  await toOrder("пять ящиков");
  await closedByPhone();
  fireEvent.change(screen.getByTestId("поле"), { target: { value: "" } });
  await closedByPhone();
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("");
});

it("окно смахнули, а код жив: идёт слежение — открывается то же место", async () => {
  await open();
  await toOrder("пять ящиков");
  await swipedAway();
  await open();
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("пять ящиков");
  expect(drawn).not.toContain("главная");
  await back();
  expect(top()).toBe("магазин");
});

it("форму на странице нарисовали заново — набранное до звонка поверх нового не всплывает", async () => {
  await open();
  await go("/order/deliver?id=5");
  fireEvent.change(screen.getByTestId("поле"), { target: { value: "500" } });
  await closedByPhone();
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("500");
  fireEvent.change(screen.getByTestId("поле"), { target: { value: "700" } });
  fireEvent.click(screen.getByTestId("заново"));
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("");
});

it("человек ушёл с вкладки — открывается она, без пустых страниц поверх", async () => {
  await open();
  act(() => router.navigate("/orders" as never));
  await closedByPhone();
  expect(top()).toBe("Заказы");
  expect(drawn).toEqual(["заказы"]);
  await back();
  expect(top()).toBe("Главная");
});

it("с «Главной» и со входа возвращать некуда", async () => {
  await open();
  await turnAway(true);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  cleanup();
  await open(null);
  expect(top()).toBe("вход");
  await turnAway(true);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("заказ отправляется — открывается то, что под ним: второй раз его не оформят", async () => {
  await open();
  await toOrder("пять ящиков");
  fireEvent.click(screen.getByTestId("отправить"));
  await closedByPhone();
  expect(top()).toBe("магазин");
  expect(useToastStore.getState().toast).toBeNull();
});

it("ответ сервера застал свёрнутым, и страница закрылась — помнится уже та, что под ней", async () => {
  await open();
  await toOrder("пять ящиков");
  await turnAway(true);
  await back();
  cleanup();
  await open();
  expect(top()).toBe("магазин");
});

it("закрылось в руках — упало или зависло: открывается «Главная»", async () => {
  await open();
  await toOrder("пять ящиков");
  // Уходил и вернулся: запись о прежнем уходе стёрта.
  await turnAway(true);
  await turnAway(false);
  cleanup();
  await open();
  expect(top()).toBe("Главная");
});

it("место открывается один раз: упадёт оно — второй запуск уже с «Главной»", async () => {
  await open();
  await toOrder();
  await closedByPhone();
  expect(top()).toBe("заказ");
  cleanup();
  await open();
  expect(top()).toBe("Главная");
});

it.each<[string, Person | null]>([["другой человек", { id: 8, role: "agent" }], ["другая должность", { id: 7, role: "operator" }]])("%s — чужое место не открывается, и след его стёрт", async (_, person) => {
  await open();
  await toOrder("пять ящиков");
  await closedByPhone(person);
  expect(top()).toBe("Главная");
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("вышел из учётной записи — открывается вход, а под ним ничего прежнего", async () => {
  await open();
  await toOrder("пять ящиков");
  await closedByPhone(null);
  expect(top()).toBe("вход");
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it.each([["через час — новое дело, а не прерванное", -61], ["часы перевели назад — записи верить нельзя", 5]])("%s", async (_, minutes) => {
  await open();
  await toOrder();
  await change(kept => ({ ...kept, at: Date.now() + minutes * 60_000 }));
  expect(top()).toBe("Главная");
});

it("тем временем приехала новая версия — место то же, а набранное в прежней ей не подсовываем", async () => {
  await open();
  await toOrder("пять ящиков");
  await change(kept => ({ ...kept, version: "mobile/прежняя" }));
  expect(top()).toBe("заказ");
  expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("");
  expect(useToastStore.getState().toast).toBeNull();
});

it.each(["{не то", "null", JSON.stringify({ ownerId: 7, role: "agent", at: 0 }), "NOW"])("запись битая (%s) — «Главная», а не вечная заставка", async raw => {
  await AsyncStorage.setItem(KEY, raw === "NOW" ? JSON.stringify({ version: "mobile/test", ownerId: 7, role: "agent", at: Date.now(), tabs: [], pages: [{}] }) : raw);
  await open();
  expect(top()).toBe("Главная");
});

it("страницы, которой в новой версии нет, — пропускается, остальные на месте", async () => {
  await open();
  await toOrder();
  await change(kept => ({ ...kept, pages: [...kept.pages as object[], { name: "старая/страница" }] }));
  expect(top()).toBe("заказ");
});

it("открыли ссылкой на страницу — открыта она, а не прежнее место", async () => {
  await open();
  await toOrder();
  await phoneCloses();
  await open(AGENT, PAGES, "/order/55");
  expect(top()).toBe("карточка");
  expect(params("карточка")).toEqual({ id: "55" });
});

it("память телефона молчит — через пять секунд открывается «Главная», заставка не висит вечно", async () => {
  const { getItem } = AsyncStorage;
  AsyncStorage.getItem = key => (key === KEY ? new Promise(() => {}) : getItem(key));
  try {
    await open();
    expect(document.querySelector("[role=tab]")).toBeNull();
    await wait(5100);
    expect(top()).toBe("Главная");
  } finally { AsyncStorage.getItem = getItem; }
}, 15_000);

it("исправляли отвергнутый заказ, а он уже ушёл — открывается то, что под ним", async () => {
  const waits = { id: "off-1", synced: false, input: { shopId: 12, items: [] } };
  const load = useOfflineStore.getState().load;
  for (const [orders, now] of [[[waits], "заказ"], [[], "карточка"]] as const) {
    useOfflineStore.setState({ load: async () => { useOfflineStore.setState({ orders } as never); } } as never);
    await open();
    await go("/order/55");
    await go("/order/new?fix=off-1");
    await closedByPhone();
    expect(top()).toBe(now);
    cleanup();
  }
  useOfflineStore.setState({ load } as never);
});

describe("телефон закрыл приложение из-под камеры", () => {
  // Снимок находится один раз: второй, кто спросит, его уже не получит.
  const shotFor = (what: "shop" | "report" | "visit") => jest.mocked(recoverShot).mockResolvedValueOnce(what);

  it("снимали магазин — анкета та же, со снимком из её черновика, под ней начатый заказ", async () => {
    await open();
    await toOrder("пять ящиков");
    await go("/shop/new?order=1");
    shotFor("shop");
    await closedByPhone();
    expect(screen.getAllByTestId("анкета")).toHaveLength(1);
    // Без was: снимок лёг в черновик на телефоне, набранное анкета берёт оттуда же.
    expect(params("анкета")).toEqual({ order: "1", resume: "1" });
    await back();
    expect((screen.getByTestId("поле") as HTMLInputElement).value).toBe("пять ящиков");
  });

  it("места не осталось — анкета открывается поверх «Главной», как раньше, и одна", async () => {
    shotFor("shop");
    await open();
    expect(screen.getAllByTestId("анкета")).toHaveLength(1);
    expect(params("анкета")).toEqual({ resume: "1" });
    await back();
    expect(top()).toBe("Главная");
  });

  it("снимали полку — отчёт тот же; а не помним, чей он, — «Главная»", async () => {
    await open();
    await go("/merchandiser/visit?planId=5&shopId=12&shopName=X");
    shotFor("report");
    await closedByPhone();
    expect(params("отчёт")).toEqual({ planId: "5", shopId: "12", shopName: "X", resume: "1" });
    cleanup();
    shotFor("report");
    await open();
    expect(top()).toBe("Главная");
  });
});

it("страница сломалась — туда же не возвращаем, а починилась — место снова помнится", async () => {
  const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
  await open(AGENT, { ...PAGES, "order/[id]": Broken });
  await go("/shop/12");
  await go("/order/55");
  expect(screen.getByText("Повторить")).toBeTruthy();
  await turnAway(true);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  await turnAway(false);
  fireEvent.click(screen.getByText("Повторить"));
  await wait();
  expect(top()).toBe("Главная");
  await go("/shop/12");
  await closedByPhone();
  expect(top()).toBe("магазин");
  quiet.mockRestore();
});

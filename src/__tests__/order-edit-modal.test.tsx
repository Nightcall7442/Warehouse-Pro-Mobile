/**
 * Окно правки заказа.
 *
 * Разбор числа проверен отдельно (order-money.test.ts), но беда была не в
 * разборе, а в поле: оно переписывало себя на каждом нажатии числом, которое
 * само же и посчитало. Набранная точка исчезала на лету, и 2,5 кг молча
 * становились 2 кг. Такое ловится только на самом поле.
 *
 * Нарочные поломки: слать скидку, когда её не трогали, — падает «заметка
 * уходит одна»; слать пустую скидку вместо нуля — «стёртая скидка снимается»;
 * спрашивать только о количествах — «о заметке тоже спросит»; погасить отказ
 * каталога в пустой список — «каталог не загрузился».
 */
// Значки к делу не относятся; заглушка компонентом, а не строкой, чтобы
// react-dom не ругался на регистр имени.
jest.mock("@expo/vector-icons", () => ({ Feather: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));

import React from "react";
import { Alert } from "react-native";
import { render, screen, fireEvent } from "@testing-library/react";
import { OrderEditModal, type OrderChange } from "../components/order/OrderEditModal";
import type { CatalogProduct } from "../components/order/OrderProductPicker";
import { answer } from "../__mocks__/screen-doubles";
import type { ThemeColors } from "../theme";

const colors = {
  bg: { secondary: "#fff", card: "#f7f7f7", input: "#eee", elevated: "#e0e0e0" },
  text: { primary: "#000", secondary: "#444", tertiary: "#666", muted: "#999" },
  border: { default: "#ddd", subtle: "#eee", full: "#ccc" },
  accent: { primary: "#3b6fe0" },
  // Чернила поверх заливки бренда: активная вкладка окна.
  brand: { ink: "#ffffff" },
  // Набор намеренно неполный: от палитры здесь нужны только те ветки, которых
  // окно касается само.
  status: { danger: "#d45050" },
} as unknown as ThemeColors;

const items = [
  // productId — не украшение: по нему окно отличает добавленную строку от
  // правки существующей, и по нему же не даёт завести один товар дважды.
  { id: 7, productId: 70, productName: "Молоко", quantity: 3, unitPrice: 12000, unit: "kg" },
];
const twoItems = [...items, { id: 8, productId: 80, productName: "Кефир", quantity: 1, unitPrice: 9000, unit: "pcs" }];

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
beforeEach(() => alert.mockClear());

function open(over: Partial<React.ComponentProps<typeof OrderEditModal>> = {}) {
  const onSave = jest.fn<void, [OrderChange]>();
  const onClose = jest.fn();
  const onNeedCatalog = jest.fn();
  const show = (more: typeof over = {}) => (
    <OrderEditModal visible notes="" discount="" items={items} saving={false} onSave={onSave} onClose={onClose} onNeedCatalog={onNeedCatalog} colors={colors} {...over} {...more} />
  );
  const view = render(show());
  // Окно рисуется отдельным слоем, а не внутри container, поэтому поле ищем по всему документу.
  const input = document.querySelector("input") as HTMLInputElement;
  return { ...view, update: (more: typeof over) => view.rerender(show(more)), input, onSave, onClose, onNeedCatalog };
}
const save = () => fireEvent.click(screen.getByTestId("order-edit-save"));
const close = () => fireEvent.click(screen.getAllByLabelText("Закрыть").at(-1)!);

describe("количество в правке заказа", () => {
  it("набранная точка остаётся в поле", () => {
    const { input } = open();
    fireEvent.change(input, { target: { value: "2." } });
    // Раньше здесь оказывалось «2»: поле переписывалось разобранным числом, и
    // дробное количество набрать было нельзя вовсе.
    expect(input.value).toBe("2.");
  });

  it("дробное уходит на сервер дробным", () => {
    const { input, onSave } = open();
    fireEvent.change(input, { target: { value: "2,5" } });
    save();
    // Полкило — разница между возвратом магазина и недостачей склада.
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 2.5 }], details: null });
  });

  it("пустое поле — ноль, а не NaN", () => {
    /*
      Проверяется РАЗБОР: пустая строка не должна давать NaN. Позиций в заказе
      две, потому что обнулить единственную нельзя — заказ без позиций
      отвергает и сервер, и окно (проверка ниже).
    */
    const { input, onSave } = open({ items: twoItems });
    fireEvent.change(input, { target: { value: "" } });
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 0 }], details: null });
  });

  it("последнюю позицию убрать нельзя", () => {
    /*
      Заказ без позиций сервер отвергает («В заказе должна остаться хотя бы
      одна позиция»). Окно объясняет сразу и называет выход — отменить заказ
      целиком.
    */
    const { onSave, input } = open();
    fireEvent.change(input, { target: { value: "0" } });
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(alert.mock.calls[0][0]).toBe("Пустой заказ");
  });

  it("без правок сохранять нечего", () => {
    const { onSave } = open();
    save();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("убранная позиция уходит нулём, а не пропадает из списка", () => {
    /*
      Главное в правке состава. Сервер оставляет как было всё, чего нет в
      присланном списке (services/order-items.ts: «Lines the caller did not
      mention stay as they are»), — то есть просто не прислать строку значит НЕ
      удалить её, а молча сохранить вместе с резервом на складе.
    */
    const { onSave } = open({ items: twoItems });
    fireEvent.click(screen.getByLabelText("Убрать Молоко"));
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 0 }], details: null });
  });

  it("убранное можно вернуть", () => {
    // Строка гаснет, а не исчезает: пропади она совсем — нажавший мимо не понял
    // бы, что произошло, и отменить это было бы нечем.
    const { onSave } = open({ items: twoItems });
    fireEvent.click(screen.getByLabelText("Убрать Молоко"));
    fireEvent.click(screen.getByLabelText("Вернуть Молоко"));
    save();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("единица подписана из общего справочника", () => {
    // «kg» — килограммы; код из базы курьеру и агенту не показываем.
    open();
    expect(screen.getByText(/3 кг/)).toBeTruthy();
  });
});

describe("добавить товар", () => {
  const cream: CatalogProduct = { id: 99, name: "Сметана", code: "СМ-15", barcode: "4780001", unitPrice: 15000, unit: "pcs" };

  it("каталог просят у экрана, а не тянут сами", () => {
    // Каталог грузит экран: окно осталось разметкой и рисуется без провайдера запросов.
    const { onNeedCatalog } = open();
    fireEvent.click(screen.getByText("Добавить товар"));
    expect(onNeedCatalog).toHaveBeenCalledTimes(1);
  });

  it("добавленное уходит товаром, а не позицией", () => {
    // Сервер различает правку позиции (itemId) и вставку новой (productId):
    // перепутай — и он ответит «позиция заказа не найдена» на добавление.
    const { onSave } = open({ catalog: [cream] });
    fireEvent.click(screen.getByText("Добавить товар"));
    fireEvent.click(screen.getByText("Сметана"));
    save();
    // Без unitPrice: цену новой строке назначает сервер — по магазину и
    // прайс-листу заказа, с отметкой, из какого списка она взята.
    expect(onSave).toHaveBeenCalledWith({ items: [{ productId: 99, quantity: 1 }], details: null });
  });

  it("товар, который уже в заказе, прибавляется к своей строке", () => {
    // Вторую строку того же товара сервер отвергает.
    const { onSave } = open({ catalog: [{ id: 70, name: "Молоко 3,2 %", unitPrice: 12000 }] });
    fireEvent.click(screen.getByText("Добавить товар"));
    fireEvent.click(screen.getByText("Молоко 3,2 %"));
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 4 }], details: null });
  });

  it("ищется и по коду, и по штрихкоду", () => {
    open({ catalog: [cream, { id: 98, name: "Творог", unitPrice: 9000 }] });
    fireEvent.click(screen.getByText("Добавить товар"));
    for (const words of ["см-15", "4780001", " сметана "]) {
      fireEvent.change(screen.getByTestId("order-pick-search"), { target: { value: words } });
      expect(screen.getByText("Сметана")).toBeTruthy();
      expect(screen.queryByText("Творог")).toBeNull();
    }
    fireEvent.change(screen.getByTestId("order-pick-search"), { target: { value: "нет такого" } });
    expect(screen.getByText("Ничего не нашлось")).toBeTruthy();
  });

  it("каталог не загрузился — сказано словами и можно повторить", () => {
    // Отказ гасился в пустой список, и окно крутило колесо, пока его не закроют.
    const { update, onNeedCatalog } = open();
    fireEvent.click(screen.getByText("Добавить товар"));
    update({ catalogFailed: true });
    expect(screen.getByText(/Каталог не загрузился/)).toBeTruthy();
    fireEvent.click(screen.getByText("Повторить"));
    expect(onNeedCatalog).toHaveBeenCalledTimes(2);
  });

  it("закрыть выбор товара — вернуться к составу, набранное цело", () => {
    const { input, onClose, onSave } = open({ catalog: [cream] });
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.click(screen.getByText("Добавить товар"));
    close();
    expect(onClose).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 5 }], details: null });
  });
});

describe("заметка и скидка", () => {
  const details = () => fireEvent.click(screen.getByText("Детали"));

  it("заметка уходит одна: скидку, которую не трогали, повтор бы округлил", () => {
    const { onSave } = open({ notes: "Позвонить", discount: "2.35" });
    details();
    fireEvent.change(screen.getByTestId("order-edit-note"), { target: { value: "Позвонить до обеда" } });
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [], details: { notes: "Позвонить до обеда" } });
  });

  it("стёртая заметка стирается, стёртая скидка снимается", () => {
    // Пустое поле уходило как «не трогали», и убрать их было нельзя вовсе.
    const { onSave } = open({ notes: "Позвонить", discount: "5" });
    details();
    fireEvent.change(screen.getByTestId("order-edit-note"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("order-edit-discount"), { target: { value: "" } });
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [], details: { notes: "", discount: "0" } });
  });

  it("правки обеих вкладок уходят одним сохранением", () => {
    // Кнопок было две, и каждая закрывала окно вместе с несохранённым на соседней.
    const { input, onSave } = open();
    fireEvent.change(input, { target: { value: "4" } });
    details();
    fireEvent.change(screen.getByTestId("order-edit-discount"), { target: { value: "7" } });
    save();
    expect(onSave).toHaveBeenCalledWith({ items: [{ itemId: 7, quantity: 4 }], details: { discount: "7" } });
  });

  it("агенту вкладки нет: сервер правит заметку и скидку только офису", () => {
    open({ canEditDetails: false });
    expect(screen.queryByText("Детали")).toBeNull();
  });
});

describe("выход", () => {
  it("ничего не менял — закрывается сразу", () => {
    const { onClose } = open();
    close();
    expect(onClose).toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it("о заметке тоже спросит, а не только о количествах", () => {
    const { onClose } = open({ notes: "Позвонить" });
    fireEvent.click(screen.getByText("Детали"));
    fireEvent.change(screen.getByTestId("order-edit-note"), { target: { value: "Позвонить до обеда" } });
    close();
    expect(onClose).not.toHaveBeenCalled();
    expect(answer(alert, true)).toBe("Закрыть без сохранения?");
    expect(onClose).toHaveBeenCalled();
  });

  it("пока сохраняется, окно не закрыть: ответ придёт сюда", () => {
    const { input, update, onClose } = open();
    fireEvent.change(input, { target: { value: "4" } });
    update({ saving: true });
    close();
    expect(onClose).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });
});

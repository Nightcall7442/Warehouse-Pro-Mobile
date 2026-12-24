import { readFileSync } from "fs";
import { join } from "path";

/**
 * Экраны доставщика.
 *
 * Две находки, обе про одно: работа курьера была не видна там, где он её
 * ищет.
 */
const root = join(__dirname, "..", "..");
const LAYOUT = readFileSync(join(root, "app", "(tabs)", "_layout.tsx"), "utf8");
// Правило видимости вкладок живёт отдельным модулем — спрашиваем у него, а не
// у текста экрана.
import { isTabVisible } from "../lib/tabs";

describe("у доставщика есть панель, а не один пункт", () => {
  test("экран доставок не спрятан от всех подряд", () => {
    // «deliveries» лежал в списке всегда скрытых. У доставщика оставалась одна
    // вкладка — «Главная», — а на сам экран доставок он попадал с главной, и
    // панель внизу этого экрана его не показывала.
    const at = LAYOUT.indexOf("const ALWAYS_HIDDEN");
    const line = LAYOUT.slice(at, LAYOUT.indexOf("\n", at));
    if (line.includes("deliveries")) {
      throw new Error("экран доставок снова скрыт у всех ролей, включая доставщика");
    }
  });

  test("доставки показываются доставщику", () => {
    if (!isTabVisible("deliveries", "courier")) {
      throw new Error("правило видимости доставок пропало");
    }
  });

  test("профиль доставщику доступен", () => {
    // Выход из аккаунта живёт только в профиле.
    if (!isTabVisible("profile", "courier")) {
      throw new Error("профиль снова скрыт у доставщика");
    }
  });

  test("у доставщика видно больше одного пункта", () => {
    // Панель из одного пункта — это не панель: до всего остального нечем
    // дойти. Считаем по тому же правилу, которым пользуется сам экран.
    const all = ["index", "shops", "catalog", "orders", "plan", "plans", "targets", "deliveries", "profile", "gps", "tracking", "barcode"];
    const visible = all.filter(name => isTabVisible(name, "courier"));
    if (visible.length < 2) {
      throw new Error("у доставщика в панели остался один пункт: " + visible.join(", "));
    }
  });

  test("в панели доставщика не остаётся одного пункта", () => {
    // Пересчёт по тем же правилам, что и в самом файле: index виден всем,
    // shops и агентские вкладки — нет, планы и нормы — только руководителю.
    const hiddenLine = LAYOUT.slice(LAYOUT.indexOf("const ALWAYS_HIDDEN"));
    const alwaysHidden = (hiddenLine.slice(0, hiddenLine.indexOf("\n")).match(/"(\w+)"/g) ?? [])
      .map(s => s.replace(/"/g, ""));
    const all = ["index", "shops", "catalog", "orders", "plan", "plans", "targets", "deliveries", "profile", "gps", "tracking", "barcode"];
    const visible = all.filter(name => {
      if (alwaysHidden.includes(name)) return false;
      if (name === "catalog" || name === "orders") return false;   // не доставщику
      if (name === "profile") return true;                          // доставщику доступен
      if (name === "plans" || name === "targets") return false;     // руководителю
      if (name === "shops") return false;                           // не доставщику
      if (name === "deliveries") return true;
      return true;
    });
    if (visible.length < 3) {
      throw new Error(`у доставщика в панели ${visible.length} пункт(а): ${visible.join(", ")}`);
    }
  });
});

// Отметки без связи, «в пути» и «ждут отправки» — courier-route.test.tsx: на самом экране.

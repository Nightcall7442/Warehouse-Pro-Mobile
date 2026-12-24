import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { isTabVisible, tabsOf } from "../lib/tabs";

/**
 * iPhone: панель вкладок и safe-area (владелец, 17.09.2026: «в айфонах
 * ублюдски выглядит, у супервайзера слишком много табов»).
 *
 *   · супервайзеру — ровно четыре вкладки: главная, карта, планы, магазины;
 *     агенту — пять, как было; «нормы» ни у кого не вкладка, но дверь к ним
 *     есть — из «Планов», со стрелкой назад;
 *   · директору — пять своих (24.12.2026: «директору тоже нужна мобильная
 *     часть»): главная, заказы, команда, магазины, деньги; карта, планы и
 *     нормы открываются с главной и из «Команды» — поверх, со стрелкой;
 *   · оператору — главная, заказы, магазины, профиль, как на сайте: «Планы»
 *     у него были всегда пусты, чужих визитов сервер ему не отдаёт;
 *   · навигатор не рисует свою шапку над экранами, которые рисуют свою:
 *     иначе на iOS две шапки, а у «gps» — имя маршрута в заголовке;
 *   · каждый экран во вкладках красит корень цветом фона и отбивает верх под
 *     чёлку — сам (insets.top) или общей полосой: TopBar, HomeBar, ScreenHeader;
 *     иначе на iPhone белые/чёрные пятна и заголовок под часами;
 *   · карточка заказа отбивает низ под домашнюю полоску.
 */
const root = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
const LAYOUT = strip(read("app", "(tabs)", "_layout.tsx"));

function must(ok: boolean, why: string): void { if (!ok) throw new Error(why); }
const visible = (role: string) => ["index", "shops", "catalog", "orders", "plan", "plans", "targets", "deliveries", "profile", "debtors", "gps", "tracking", "barcode", "team", "money"].filter(n => isTabVisible(n, role));

describe("панель вкладок", () => {
  it("супервайзер и оператор — четыре; директор и агент — пять; «нормы» — ни у кого", () => {
    expect(visible("supervisor").sort()).toEqual(["index", "plans", "shops", "tracking"]);
    expect(visible("ceo").sort()).toEqual(["index", "money", "orders", "shops", "team"]);
    expect(visible("operator").sort()).toEqual(["index", "orders", "profile", "shops"]);
    expect(visible("agent").sort()).toEqual(["catalog", "index", "orders", "profile", "shops"]);
    for (const role of ["supervisor", "ceo", "operator", "agent", "courier", "merchandiser"]) expect(isTabVisible("targets", role)).toBe(false);
  });
  it("у директора и оператора порядок свой, а не тот, в котором объявлены экраны", () => {
    const declared = [...LAYOUT.matchAll(/<Tabs\.Screen[^>]*name="([a-z]+)"/g)].map(m => ({ name: m[1] }));
    expect(tabsOf(declared, "ceo").map(r => r.name)).toEqual(["index", "orders", "team", "shops", "money"]);
    expect(tabsOf(declared, "operator").map(r => r.name)).toEqual(["index", "orders", "shops", "profile"]);
    expect(tabsOf(declared, "supervisor").map(r => r.name)).toEqual(["index", "tracking", "shops", "plans"]);
  });
  it("«Команда» и «Деньги» — зарплаты и прибыль: только директору", () => {
    for (const role of ["operator", "supervisor", "agent", "courier", "merchandiser", undefined]) for (const name of ["team", "money"]) expect([role, name, isTabVisible(name, role)]).toEqual([role, name, false]);
  });
  it("карта стоит второй; к нормам ведёт кнопка из «Планов», обратно — стрелка", () => {
    expect(LAYOUT.indexOf('name="tracking"')).toBeLessThan(LAYOUT.indexOf('name="shops"'));
    expect(strip(read("src", "components", "plans", "SupervisorPlansView.tsx"))).toContain('router.push("/team/norms")');
    // Не вкладка: открытая вкладкой поверх чужого экрана, она заводила бы вторую панель.
    expect(read("app", "team", "norms.tsx")).toContain('from "../(tabs)/targets"');
    const targets = strip(read("app", "(tabs)", "targets.tsx"));
    // Стрелку рисует общая полоса, когда ей сказали, куда возвращаться.
    expect(targets).toMatch(/<TopBar [^>]*onBack=\{\(\) => router\.back\(\)\}/);
  });
  it("экраны со своей шапкой не получают вторую от навигатора; у gps — заголовок, а не имя маршрута", () => {
    for (const name of ["orders", "gps", "barcode", "tracking"]) {
      const m = new RegExp(`<Tabs\\.Screen[^>]*name="${name}"[\\s\\S]*?\\/>`).exec(LAYOUT);
      must(m !== null, `экран ${name} не заявлен`);
      must(m![0].includes("headerShown: false"), `у экрана ${name} две шапки`);
    }
    expect(LAYOUT).toMatch(/name="gps" options=\{\{ title: t\("Геолокация"/);
  });
});

describe("safe-area на iPhone", () => {
  const screens = readdirSync(join(root, "app", "(tabs)")).filter(f => f.endsWith(".tsx") && f !== "_layout.tsx" && f !== "plans.tsx");
  it("каждый экран во вкладках: корень крашен, верх под чёлку", () => {
    // Главная — только выбор по роли; её каркас один на всех: HomeScroll.
    const files = [...screens.filter(f => f !== "index.tsx").map(f => ["app", "(tabs)", f]), ["src", "components", "home", "HomeScroll.tsx"], ["src", "components", "plans", "SupervisorPlansView.tsx"]];
    for (const p of files) {
      const src = strip(read(...p));
      must(/flex: 1, backgroundColor: colors\.bg\.primary|backgroundColor: colors\.bg\.primary, flex: 1/.test(src), `${p.at(-1)}: корень не крашен`);
      must(/insets\.top|<ScreenHeader|<TopBar|<HomeBar/.test(src), `${p.at(-1)}: верх не отбит под чёлку`);
    }
    // Сами полосы отбивают чёлку сами; домашняя строится на общей.
    expect(strip(read("src", "components", "kit", "TopBar.tsx"))).toContain("paddingTop: insets.top");
    expect(strip(read("src", "components", "home", "HomeBar.tsx"))).toContain("<TopBar");
  });
  it("панель вкладок стоит под экраном, а не поверх него: низ экрана она не закрывает", () => {
    // Пока панель висела поверх, каждый экран считал её высоту сам, и половина ошибалась.
    must(!/position: "absolute", (?:left|bottom)/.test(LAYOUT.slice(LAYOUT.indexOf("function CustomTabBar"))) || !LAYOUT.includes("function CustomTabBar"), "панель снова висит поверх экрана");
    expect(LAYOUT).toContain("insets.bottom");
  });
  it("карточка заказа отбивает низ под домашнюю полоску", () => {
    expect(read("src", "components", "order", "OrderPage.tsx")).toContain("paddingBottom: insets.bottom + SCREEN_END");
    // У правки низ держит общая полоса с кнопкой.
    expect(read("src", "components", "order", "edit", "OrderEdit.tsx")).toContain("<BottomBar ");
    expect(read("src", "components", "kit", "BottomBar.tsx")).toContain("insets.bottom");
  });
});

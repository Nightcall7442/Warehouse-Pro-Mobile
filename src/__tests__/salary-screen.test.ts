import { readFileSync } from "fs";
import { join } from "path";

/**
 * Зарплата на телефоне.
 *
 * ── Что было ────────────────────────────────────────────────────────────────
 *
 * Зарплату получают агенты и курьеры — те, у кого веба нет вовсе, — а
 * посмотреть её на телефоне было негде. В KpiSummaryCard стоял блок
 * `{kpi.salary && …}`, и он не рисовался НИКОГДА: `kpi.agentKpi` поля `salary`
 * не возвращает и не возвращал. Блок ждал числа, которого в ответе нет, и со
 * стороны это выглядело как «зарплату на телефоне не показывают».
 *
 * ── Что проверяется ─────────────────────────────────────────────────────────
 *
 * Что число берётся у СВОЕЙ ручки, что на экране оно разложено (одной суммой
 * человек её не проверит), и что подтверждение получения есть и подтверждает
 * только своё.
 */
const root = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8").replace(/\r\n/g, "\n");

const PLAN = read("src", "components", "plans", "ScoreCard.tsx");
const PROFILE = read("app", "(tabs)", "profile.tsx");
const API = read("src", "api.ts");

/**
 * Убрать комментарии.
 *
 * Иначе УПОМИНАНИЕ считается кодом. Поймано здесь же: разбор рядом с правкой
 * называет прежнее выражение `kpi.salary`, и страж, ищущий его в файле,
 * находил объяснение вместо ошибки — то есть падал на верной правке.
 *
 * Ровно эта стража стражи уже понадобилась на сервере
 * (api/__tests__/api-surface-is-reachable.test.ts).
 */
function stripComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const PLAN_CODE = stripComments(PLAN);

/**
 * Утверждение с объяснением.
 *
 * У Jest `expect` принимает ровно один аргумент — второй он считает ошибкой
 * вызова и валит проверку с «Expect takes at most one argument», то есть
 * страж падает не на том, что стережёт. В наборе так и принято: бросать с
 * текстом, по которому видно, ЧТО сломалось.
 */
function must(ok: boolean, why: string): void {
  if (!ok) throw new Error(why);
}

describe("число берётся у своей ручки", () => {
  test("экран плана больше не ждёт зарплату от kpi.agentKpi", () => {
    /*
      Ровно та ошибка, ради которой этот файл. `kpi.salary` — отдельная ручка,
      и агентский KPI её никогда не отдавал: условие `kpi.salary &&` было
      всегда ложным.
    */
    expect(PLAN_CODE).not.toContain("kpi.salary");
    must(PLAN.includes('getMySalary("month")'), "зарплата не запрашивается вовсе");
  });

  test("в api есть все три вызова", () => {
    expect(API).toContain('trpcQuery<MySalary>("kpi.salary"');
    expect(API).toContain('trpcQuery<MyPayout[]>("kpi.myPayouts"');
    expect(API).toContain('trpcMutation("kpi.confirmPayout"');
  });

  test("под ключом зарплаты лежит один и тот же ответ, кто бы его ни запросил", () => {
    /*
      «План» клал под ["mySalary", "month"] одно число, а «Зарплата» ждала под
      тем же ключом разбор целиком: открыл План, потом Зарплату — экран падал.
      Сумму берут из ответа при чтении (select), в кэше ответ не портя.
      Поведение — в plan-screen.test.
    */
    must(/queryKey: \["mySalary", "month"\], queryFn: \(\) => getMySalary\("month"\), select:/.test(PLAN), "в кэш зарплаты кладётся не ответ сервера");
    must(!/getMySalary\("month"\)\.(then|catch)/.test(PLAN_CODE), "ответ переделан до того, как лёг в кэш");
  });
});

// Разбор суммы, выдачи и подтверждение — на настоящем экране: my-salary-screen.test.tsx.

describe("до экрана можно дойти", () => {
  test("ссылка есть в профиле у каждого, кому начисляют", () => {
    /*
      Ручка без вызова — это функция, которой нет. Тот же разбор, что и на
      сервере: экран, до которого нельзя дойти, ничем не лучше.
    */
    expect(PROFILE).toContain('router.push("/salary")');
    // Уведомление о выдаче приходит и супервайзеру с оператором, а подтвердить её
    // было негде: ведомость команды на телефоне открыта одному директору.
    expect(PROFILE).toContain('const isPaid = !!user && user.role !== "ceo";');
    expect(PROFILE).toContain("{isPaid && (");
  });

  test("и с экрана плана, где стоит сама сумма", () => {
    expect(PLAN).toContain('router.push("/salary")');
  });

  test("экран заявлен в навигации со своей шапкой", () => {
    /*
      Незаявленный экран Expo Router открывает с системной шапкой — а у этого
      своя, и заголовков оказалось бы два друг над другом. Так уже устроены
      все соседние экраны, и выпасть из этого правила легко: файл достаточно
      просто создать.
    */
    const LAYOUT = read("app", "_layout.tsx");
    must(LAYOUT.includes('<Stack.Screen name="salary"'), "экран зарплаты не заявлен в навигации");
    const at = LAYOUT.indexOf('<Stack.Screen name="salary"');
    must(LAYOUT.slice(at, LAYOUT.indexOf("/>", at)).includes("headerShown: false"),
      "у экрана зарплаты две шапки: своя и системная");
  });
});

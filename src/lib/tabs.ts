/**
 * Какие вкладки видит роль.
 *
 * Правило жило внутри CustomTabBar, и проверить его можно было только глазами
 * на собранном APK. Здесь оно отдельной функцией — потому что ошибка в нём не
 * выглядит поломкой: экран остаётся в приложении, просто до него нечем дойти.
 *
 * Так и вышло со «Слежением»: экран с картой агентов лежал в ALWAYS_HIDDEN, и
 * единственной дверью к нему была карточка «ТРЕКИНГ» на главной. Супервайзеры
 * карту не находили.
 */

/** Экраны, до которых ходят из других мест, а не с панели вкладок. */
export const ALWAYS_HIDDEN = ["gps", "barcode", "plan", "deliveries"];

/**
 * Вкладки директора — и их порядок.
 *
 * Раньше директор открывал приложение супервайзера: карта и планы визитов на
 * панели, а заказов фирмы, людей и денег не было вовсе. Его работа — решить,
 * что ждёт решения, и увидеть итог. Карта и планы открываются с «Команды».
 */
export const CEO_TABS: readonly string[] = ["index", "orders", "team", "shops", "money"];

/**
 * Вкладки оператора — те же, что у него на сайте.
 *
 * Стояли «Планы», и всегда пустые: чужих визитов сервер оператору не отдаёт, а
 * своих у него нет. Заказов, с которыми он работает весь день, не было.
 */
export const OPERATOR_TABS: readonly string[] = ["index", "orders", "shops", "profile"];

/** У кого набор вкладок свой, а не собран правилами ниже. */
const OWN_TABS: Partial<Record<string, readonly string[]>> = { ceo: CEO_TABS, operator: OPERATOR_TABS };

export type Role = "ceo" | "operator" | "supervisor" | "agent" | "merchandiser" | "courier";

/** Роли, которые смотрят за чужой работой: у них своя главная и свои экраны. */
export function isOversight(role: string | undefined): boolean {
  return role === "supervisor" || role === "ceo" || role === "operator";
}

/**
 * Кому сервер отдаёт долги всех магазинов (shop.receivablesAging стоит на
 * managementQuery: владелец, оператор, супервайзер).
 *
 * Вкладки «Долги» нет ни у кого — но экран открывается карточкой с главной и
 * прямым адресом. Агент, попавший на /debtors, видел «Не загрузилось ·
 * Insufficient permissions» (снимки для App Store, 03.10.2026): экран, который
 * роль не может использовать, не должен открываться вовсе.
 */
export function canSeeDebtors(role: string | undefined): boolean {
  return isOversight(role);
}

/**
 * Кому сервер отдаёт сводку продаж на главной: динамику, статусы заказов и
 * последние заказы (dashboard.trends / statusBreakdown / activity стоят на
 * supervisorQuery: владелец и супервайзер).
 *
 * Оператор открывает ту же главную, что и они, и видел три пустых графика —
 * под каждым отказ 403 (04.10.2026). Владелец: «убрать, если они пустые».
 */
export function canSeeSalesDashboard(role: string | undefined): boolean {
  return role === "ceo" || role === "supervisor";
}

/** Кто решает по чужим заказам: order.updateStatus на сервере — operatorQuery. */
export function isOffice(role: string | undefined): boolean {
  return role === "ceo" || role === "operator";
}

/** Кто сам ходит по магазинам: свой маршрут, свои отметки. */
export function walksVisits(role: string | undefined): boolean {
  return role === "agent" || role === "merchandiser";
}

/** Кому сервер отдаёт местоположения агентов (agent.getLocations). */
export function canSeeAgentMap(role: string | undefined): boolean {
  return role === "ceo" || role === "supervisor";
}

/** Вкладки роли в порядке панели. Своего набора нет — порядок, в котором объявлены экраны. */
export function tabsOf<T extends { name: string }>(routes: readonly T[], role: string | undefined): T[] {
  const shown = routes.filter(r => isTabVisible(r.name, role));
  const own = OWN_TABS[role ?? ""];
  return own ? shown.sort((a, b) => own.indexOf(a.name) - own.indexOf(b.name)) : shown;
}

export function isTabVisible(name: string, role: string | undefined): boolean {
  const own = OWN_TABS[role ?? ""];
  if (own) return own.includes(name);
  // «Команда» и «Деньги» — деньги и зарплаты всей фирмы: только директору.
  if (name === "team" || name === "money") return false;

  /*
    Исключение из списка скрытых: план визитов мерчендайзеру.

    Мерчендайзер видел ровно две вкладки — «Главная» и «Магазины», — а его
    работа, отчёт о визите, открывается только с экрана плана. Дверь туда
    была одна: стрелка в углу карточки «План на сегодня» на главной. Основная
    работа роли не должна прятаться за стрелкой размером с иконку.

    Агенту вкладку не даём намеренно: у него их и так пять, а план он видит
    той же карточкой на главной, где рядом лежат каталог и заказы.
  */
  if (name === "plan" && role === "merchandiser") return true;

  /*
    То же для курьера: доставки — его работа, и они были скрыты.

    У курьера оставалась ровно ОДНА вкладка, «Главная», — панель из одной
    кнопки, которая ничего не переключает. А экран доставок, ради которого
    он и открывает приложение, лежал в списке всегда скрытых: дойти до него
    можно было только плиткой с главной.
  */
  if (name === "deliveries" && role === "courier") return true;

  if (ALWAYS_HIDDEN.includes(name)) return false;

  const oversight = isOversight(role);
  const courier = role === "courier";
  const merchandiser = role === "merchandiser";

  // Своя работа агента: каталог, его заказы, его профиль.
  /*
    Профиль — тем, у кого панель иначе почти пуста.

    У курьера и мерчендайзера вкладок одна-две, и выход из учётной записи им
    приходилось искать плиткой на главной. У надзорных ролей панель полная
    (главная, магазины, планы, нормы) — им профиль в неё не добавляем, чтобы
    не тесниться: решение прежнее и намеренное.
  */
  if (name === "profile" && (courier || merchandiser)) return true;

  // Своя работа агента: каталог, его заказы, его профиль.
  if (name === "catalog" || name === "orders" || name === "profile") {
    return !oversight && !courier && !merchandiser;
  }

  /*
    Карта агентов — только тем, кому её отдаёт сервер (agent.getLocations).
    Вкладка, открывающая экран с ошибкой, хуже отсутствующей.
  */
  if (name === "tracking") return canSeeAgentMap(role);

  // Надзорные экраны: планы визитов и нормы.
  /*
    «Нормы» из панели убраны (владелец, 17.09.2026: «у супервайзера слишком
    много табов, хватит 3–4»). Надзору остаются четыре: главная, карта,
    планы, магазины. Экран норм жив и открывается кнопкой из «Планов» —
    дверь есть, просто не в панели.
  */
  if (name === "targets") return false;
  if (name === "plans") return oversight;

  /*
    Долги магазинов — надзорным ролям.

    Ровно те же три роли, что и у сервера: shop.receivablesAging стоит на
    managementQuery (владелец, оператор, супервайзер). Вкладка, открывающая
    экран с отказом, хуже отсутствующей — за этим следит проверка ролей.

    Агенту вкладки не даём: у него свой экран «Долги по моим заказам»
    (app/debts.tsx), и там разговор про накладные, а не про объезд чужих
    маршрутов.
  */
  // «Долги» из панели убраны вместе с «нормами»: у надзора четыре вкладки.
  // Дверь — карточка «Долги магазинов» на главной (когда долг есть).
  if (name === "debtors") return false;

  // Магазины — всем, кроме курьера: он едет по заказам, а не по точкам.
  if (name === "shops") return !courier;

  return true;
}

/**
 * Ход отправки — один на все очереди телефона (lib/send-lane).
 *
 * Раньше экран сначала отправлял и только при неудаче клал в очередь: система
 * закрывала приложение, пока запрос летел, и работа пропадала вместе со своим
 * ключом. Здесь — сами правила, на очереди из памяти; как по ним уходят заказы,
 * отметки курьера, визиты и магазины — offline-submit, visit-queue, shop-queue.
 */
jest.mock("../api", () => ({ API_BASE: "https://test.local" }));

import { createLane, isDue, onSent, OWNER_GONE, type LaneName, type Queued, type SendStatus } from "../lib/send-lane";
import { useAuthStore } from "../store/auth";

interface Job extends Queued { id: string; about: string; status?: SendStatus; error?: string }

const offline = () => new Error("Network Error");
const expired = () => Object.assign(new Error("Unauthorized"), { response: { status: 401 } });
const refusal = () => Object.assign(new Error("Магазин закрыт"), { serverRejected: true, forHumans: true });
const crash = () => Object.assign(new Error("Внутренняя ошибка сервера"), { serverRejected: true, trpcData: { failure: "broken" } });
const wait = (ms: number) => new Promise(r => { setTimeout(r, ms); });

const as = (id: number | null) => useAuthStore.setState({ user: id == null ? null : { id, name: "Агент", role: "agent" } as never });

/** Очередь из памяти. disk.full — запись на телефон не ложится. */
function queue(send: (job: Job, still: () => boolean) => Promise<string>) {
  let list: Job[] = [];
  const log = { sent: [] as string[], settled: [] as [string, boolean][], dropped: [] as [string[], boolean][], refused: [] as string[] };
  const disk = { full: false };
  const lane = createLane<Job, string>({
    name: "orders",
    list: () => list,
    idOf: j => j.id,
    about: j => j.about,
    mark: async (id, mark) => { list = list.map(j => (j.id === id ? { ...j, ...mark } : j)); return !disk.full; },
    settle: async (job, _value, seen) => { log.settled.push([job.id, seen]); list = list.map(j => (j.id === job.id ? { ...j, synced: true } : j)); },
    drop: async (ids, back) => { log.dropped.push([ids, Boolean(back)]); list = list.filter(j => !ids.includes(j.id)); },
    send: (job, still) => { log.sent.push(job.id); return send(job, still); },
    refused: (job, why) => { log.refused.push(`${job.id}: ${why}`); },
  });
  const put = (id: string, over: Partial<Job> = {}) => {
    list = [...list, { id, about: id, createdAt: `2026-12-24T08:00:${String(list.length).padStart(2, "0")}.000Z`, ownerId: 1, synced: false, status: "pending", ...over }];
  };
  return { lane, log, disk, put, get: (id: string) => list.find(j => j.id === id), left: () => list.filter(j => !j.synced).map(j => j.id) };
}

beforeEach(() => as(1));

describe("с экрана: что узнаёт человек и что остаётся на телефоне", () => {
  it("ушло — ответ сервера на экран, запись отмечена, остальным экранам сказано", async () => {
    const told: LaneName[] = [];
    const stop = onSent(lane => told.push(lane));
    const q = queue(async () => "№ 1191");
    q.put("a");
    expect(await q.lane.submit("a", true, 50)).toEqual({ result: "sent", value: "№ 1191" });
    stop();
    expect(q.log.settled).toEqual([["a", true]]);
    expect(told).toEqual(["orders"]);
  });

  it("нет связи — остаётся в очереди с причиной и уйдёт само", async () => {
    const q = queue(async () => { throw offline(); });
    q.put("a");
    expect(await q.lane.submit("a", true, 50)).toMatchObject({ result: "waiting", failure: "offline" });
    expect(q.get("a")).toMatchObject({ synced: false, status: "failed", failure: "offline", retryable: true });
  });

  it("сервер отказал при человеке — запись возвращена ему: в очереди её нет, снимки не стёрты", async () => {
    const q = queue(async () => { throw refusal(); });
    q.put("a");
    expect(await q.lane.submit("a", true, 50)).toMatchObject({ result: "refused", why: "Магазин закрыт" });
    expect(q.left()).toEqual([]);
    expect(q.log.dropped).toEqual([[["a"], true]]);
    // Сказано ответом — второго сообщения о том же нет.
    expect(q.log.refused).toEqual([]);
  });

  it("не легла на диск — ждём ответа до конца; не ушла — так и говорим, а не «уйдёт само»", async () => {
    let answer = () => {};
    const q = queue(() => new Promise((_ok, no) => { answer = () => no(offline()); }));
    q.disk.full = true;
    q.put("a");
    const outcome = q.lane.submit("a", false, 10);
    await wait(40);
    answer();
    expect(await outcome).toMatchObject({ result: "lost" });
    expect(q.left()).toEqual([]);
  });

  it("ответ идёт дольше терпения — отпускаем; успех придёт позже", async () => {
    const told: LaneName[] = [];
    const stop = onSent(lane => told.push(lane));
    let answer = (_v: string) => {};
    const q = queue(() => new Promise(ok => { answer = ok; }));
    q.put("a");
    expect(await q.lane.submit("a", true, 10)).toEqual({ result: "waiting", failure: "slow", why: "" });
    // Теперь она «отправляется из очереди»: на полосе и в списке уже видна.
    expect(q.get("a")?.status).toBe("syncing");
    expect(told).toEqual([]);
    answer("ok");
    await wait(5);
    stop();
    expect(q.log.settled).toEqual([["a", false]]);
    expect(told).toEqual(["orders"]);
  });

  it("поздний отказ — запись ждёт человека в списке, и ему сказано", async () => {
    let answer = () => {};
    const q = queue(() => new Promise((_ok, no) => { answer = () => no(refusal()); }));
    q.put("a");
    await q.lane.submit("a", true, 10);
    answer();
    await wait(5);
    expect(q.get("a")).toMatchObject({ retryable: false, error: "Магазин закрыт" });
    expect(q.log.refused).toEqual(["a: Магазин закрыт"]);
  });
});

describe("проход по очереди", () => {
  it("нет связи, сервер лежит или вход истёк — остальные ждут, а не бьются туда же", async () => {
    for (const error of [offline(), expired(), Object.assign(new Error("x"), { response: { status: 503 } })]) {
      const q = queue(async () => { throw error; });
      q.put("a"); q.put("b");
      expect(await q.lane.pass()).toEqual({ synced: 0, failed: 1 });
      expect(q.log.sent).toEqual(["a"]);
      expect(q.get("b")).toMatchObject({ status: "pending" });
    }
  });

  it("сервер споткнулся на одной — следующие уходят, а эта ждёт всё дольше и не задерживает их", async () => {
    const q = queue(async job => { if (job.id === "a") throw crash(); return "ok"; });
    q.put("a"); q.put("b");
    expect(await q.lane.pass()).toEqual({ synced: 1, failed: 1 });
    expect(q.get("a")).toMatchObject({ failure: "broken", retryable: true, attempts: 1 });
    // Сразу же не долбим…
    await q.lane.pass();
    expect(q.log.sent).toEqual(["a", "b"]);
    // …но по нажатию пробуем немедленно.
    await q.lane.pass({ now: true });
    expect(q.log.sent).toEqual(["a", "b", "a"]);
    expect(q.get("a")?.attempts).toBe(2);
  });

  it("пауза удваивается до часа; часы перевели назад — не ждём до завтра", () => {
    const now = Date.parse("2026-12-24T09:00:00Z");
    const ago = (min: number) => now - min * 60_000;
    expect(isDue({ attempts: 1, triedAt: ago(1) }, now)).toBe(false);
    expect(isDue({ attempts: 1, triedAt: ago(2) }, now)).toBe(true);
    expect(isDue({ attempts: 3, triedAt: ago(7) }, now)).toBe(false);
    expect(isDue({ attempts: 7, triedAt: ago(59) }, now)).toBe(false);
    expect(isDue({ attempts: 7, triedAt: ago(60) }, now)).toBe(true);
    expect(isDue({ attempts: 2, triedAt: now + 3_600_000 }, now)).toBe(true);
    expect(isDue({}, now)).toBe(true);
  });

  it("восьмой раз подряд — решает человек: сама больше не уходит, но «Повторить» работает", async () => {
    let down = true;
    const q = queue(async () => { if (down) throw crash(); return "ok"; });
    q.put("a", { attempts: 7 });
    await q.lane.pass({ now: true });
    expect(q.get("a")).toMatchObject({ retryable: false, attempts: 8 });
    expect(q.log.refused).toHaveLength(1);
    await q.lane.pass({ now: true });
    expect(q.log.sent).toEqual(["a"]);
    down = false;
    expect(await q.lane.retry("a")).toBe(true);
    expect(q.left()).toEqual([]);
  });
});

describe("одна работа — одна отправка", () => {
  it("нажали «Подтвердить», «Повторить», и тут же пошёл проход — запрос один", async () => {
    let answer = (_v: string) => {};
    const q = queue(() => new Promise(ok => { answer = ok; }));
    q.put("a");
    const all = [q.lane.submit("a", true, 1000), q.lane.pass(), q.lane.retry("a")];
    await wait(5);
    answer("ok");
    await Promise.all(all);
    expect(q.log.sent).toEqual(["a"]);
  });

  it("новая отметка о том же отменяет прежнюю, не ушедшую: «отложен» не откатит «посещён»", async () => {
    const q = queue(async () => "ok");
    q.put("отложен", { about: "визит 5" });
    q.put("посещён", { about: "визит 5" });
    q.put("другой", { about: "визит 6" });
    await q.lane.submit("посещён", true, 50);
    expect(q.log.sent).toEqual(["посещён"]);
    expect(q.left()).toEqual(["другой"]);
  });

  it("прежняя о том же ещё летит — новая ждёт её и уходит второй", async () => {
    const answers: (() => void)[] = [];
    const q = queue(() => new Promise(ok => { answers.push(() => ok("ok")); }));
    q.put("выехал", { about: "заказ 9" });
    const first = q.lane.submit("выехал", true, 1000);
    await wait(1);
    q.put("доставлен", { about: "заказ 9" });
    expect(q.lane.replacedBy(q.get("доставлен") as Job)).toEqual([]);
    const second = q.lane.submit("доставлен", true, 1000);
    await wait(5);
    expect(q.log.sent).toEqual(["выехал"]);
    answers[0]();
    await wait(5);
    answers[1]();
    expect((await first).result).toBe("sent");
    expect((await second).result).toBe("sent");
    expect(q.log.sent).toEqual(["выехал", "доставлен"]);
  });

  it("прежняя долетела до обрыва связи — остаётся одна новая: «не доставлен» следом за «доставлен» не уйдёт", async () => {
    const answers: (() => void)[] = [];
    const q = queue(() => new Promise((_, no) => { answers.push(() => no(offline())); }));
    q.put("не доставлен", { about: "заказ 9" });
    const first = q.lane.submit("не доставлен", true, 1000);
    await wait(1);
    q.put("доставлен", { about: "заказ 9" });
    const second = q.lane.submit("доставлен", true, 1000);
    answers[0]();
    await first;
    await wait(1);
    answers[1]();
    expect(await second).toMatchObject({ result: "waiting", failure: "offline" });
    expect(q.left()).toEqual(["доставлен"]);
  });

  it("ушла из очереди — прежний отказ по тому же убран: он уже ни о чём", async () => {
    const q = queue(async () => "ok");
    q.put("старый", { about: "визит 5", retryable: false, status: "failed", error: "Визит заблокирован" });
    q.put("новый", { about: "визит 5" });
    await q.lane.pass();
    expect(q.log.sent).toEqual(["новый"]);
    expect(q.left()).toEqual([]);
  });
});

describe("телефон отдали сменщику", () => {
  it("чужое и ничьё не уходит и не повторяется", async () => {
    const q = queue(async () => "ok");
    q.put("чужое", { ownerId: 2 });
    q.put("ничьё", { ownerId: undefined });
    await q.lane.pass({ now: true });
    expect(await q.lane.retry("чужое")).toBe(false);
    expect(q.log.sent).toEqual([]);
  });

  it("вышел посреди прохода — остаток ждёт хозяина, без пометки об ошибке", async () => {
    const q = queue(async (_job, still) => {
      as(2);
      if (!still()) throw OWNER_GONE;
      return "ok";
    });
    q.put("a"); q.put("b");
    await q.lane.pass();
    expect(q.log.sent).toEqual(["a"]);
    expect(q.get("a")).toMatchObject({ status: "pending", synced: false });
    expect(q.get("a")?.error).toBeUndefined();
    expect(q.log.refused).toEqual([]);
  });
});

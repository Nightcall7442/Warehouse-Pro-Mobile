/**
 * Картинка с сервера: сменился ключ или моргнула связь — не серая навсегда.
 *
 * Было: ключ читали один раз на все картинки, и после продления входа сетка
 * товаров оставалась серой до перезапуска. Серой её делал и минутный обрыв.
 */
import { act, cleanup, render } from "@testing-library/react";
import { focusManager, onlineManager } from "@tanstack/react-query";

interface Shown { source: { uri: string; headers?: { Authorization: string } }; resizeMethod?: string; onError: () => void }
let mockKey: string | null = "old";
const mockRead = jest.fn(async () => mockKey);
let mockShown: Shown[] = [];
jest.mock("../storage", () => ({ SecureStore: { getItemAsync: () => mockRead() } }));
jest.mock("../api", () => ({ API_BASE: "https://server" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: ({ children }: { children?: unknown }) => <>{children as never}</> }));
jest.mock("react-native", () => ({ ...jest.requireActual("react-native"), Image: (p: Shown) => { mockShown.push(p); return <i data-testid="picture" />; } }));

import { SecureImage } from "../components/SecureImage";
import { ShopAvatar } from "../components/kit/ShopAvatar";

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const last = () => mockShown.at(-1)!;
const seen = () => document.querySelectorAll("[data-testid=picture]").length;

beforeEach(() => { mockShown = []; mockRead.mockClear(); });
afterEach(cleanup);

it("ключ продлили — картинка пробует ещё раз с новым, и хранилище читают один раз на всех", async () => {
  render(<>{[1, 2, 3].map(i => <SecureImage key={i} uri={`/api/photos/product/${i}`} />)}</>);
  await settle();
  expect(mockShown.map(p => p.source.headers?.Authorization)).toEqual(["Bearer old", "Bearer old", "Bearer old"]);
  mockKey = "new";
  mockRead.mockClear();
  const broken = mockShown;
  mockShown = [];
  await act(async () => { for (const p of broken) p.onError(); await new Promise(r => setTimeout(r, 0)); });
  expect(mockShown.map(p => p.source.headers?.Authorization)).toEqual(["Bearer new", "Bearer new", "Bearer new"]);
  expect(mockRead).toHaveBeenCalledTimes(1);
});

it("ключ тот же — не открылась; связь или человек вернулись — пробует снова", async () => {
  mockKey = "same";
  render(<SecureImage uri="/api/photos/product/7" />);
  await settle();
  const fail = async () => { await act(async () => { last().onError(); await new Promise(r => setTimeout(r, 0)); }); };
  // Первая неудача — ещё с ключом прошлой картинки: берёт нынешний и пробует ещё раз.
  await fail();
  expect(last().source.headers?.Authorization).toBe("Bearer same");
  await fail();
  expect(seen()).toBe(0);
  act(() => { onlineManager.setOnline(false); onlineManager.setOnline(true); });
  expect(seen()).toBe(1);
  await fail();
  expect(seen()).toBe(0);
  act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
  expect(seen()).toBe(1);
});

it("снимок лица не открылся — остаются буквы имени, а не значок картинки поверх них; вернулась связь — пробует снова", async () => {
  const { container } = render(<ShopAvatar id={1} name="Али Валиев" photo="https://cdn/face.jpg" />);
  await act(async () => { last().onError(); await new Promise(r => setTimeout(r, 0)); });
  expect(seen()).toBe(0);
  expect(container.textContent).toBe("АВ");
  expect(container.querySelector("feather")).toBeNull();
  act(() => { onlineManager.setOnline(false); onlineManager.setOnline(true); });
  expect(seen()).toBe(1);
});

it("читается под размер места, а не целиком; чужая ссылка — сразу и без ключа", async () => {
  render(<SecureImage uri="https://cdn/x.jpg" />);
  expect(last().source).toEqual({ uri: "https://cdn/x.jpg" });
  expect(last().resizeMethod).toBe("resize");
  render(<SecureImage uri="/api/photos/shop/1" />);
  await settle();
  expect(last()).toMatchObject({ source: { uri: "https://server/api/photos/shop/1" }, resizeMethod: "resize" });
});

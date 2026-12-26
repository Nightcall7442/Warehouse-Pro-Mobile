/**
 * Настоящие телефоны: что едет в установочный файл и чем красится система.
 *
 * Было: в файл ехали четыре архитектуры (две — для эмулятора), 19 наборов
 * значков, 16 начертаний шрифта и пять модулей, которых никто не звал; кнопки
 * «назад/домой» и вопросы системы оставались цвета телефона, а не приложения.
 */
import fs from "fs";
import path from "path";
import { Appearance } from "react-native";
import { DarkColors, LightColors } from "../theme";
import { remembering } from "../storage";
import { useThemeStore } from "../store/theme";

const root = path.join(__dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const walk = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(f =>
  f.isDirectory() ? (/^__/.test(f.name) ? [] : walk(`${dir}/${f.name}`)) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []);
const code = [...walk("app"), ...walk("src"), "index.js"].map(file => ({ file, text: read(file) }));
const app = JSON.parse(read("app.json")).expo as { version: string; runtimeVersion: string; plugins: (string | [string, Record<string, unknown>])[] };
const plugin = (name: string) => (app.plugins.find(p => Array.isArray(p) && p[0] === name) as [string, never] | undefined)?.[1];

describe("в установочный файл едет только нужное", () => {
  it.each([
    ["значки", /from "@expo\/vector-icons"/],
    ["шрифты", /from "@expo-google-fonts\/[a-z-]+"/],
    ["языки дат", /from "date-fns(\/locale)?"/],
  ])("%s берутся своим путём, а не из общего файла", (_what, barrel) => {
    expect(code.filter(f => barrel.test(f.text)).map(f => f.file)).toEqual([]);
  });

  it("каждый модуль из зависимостей кому-то нужен", () => {
    /** Нужны не нам, а expo-router и стенду в браузере. */
    const forOthers = ["expo-linking", "react-native-screens", "react-dom", "react-native-web", "react-refresh"];
    const all = [...code.map(f => f.text), read("app.json").replace(/node_modules\//g, ""), read("babel.config.js"), read("metro.config.js")].join("\n");
    const names = Object.keys(JSON.parse(read("package.json")).dependencies as object);
    expect(names.filter(n => !forOthers.includes(n) && !new RegExp(`["']${n.replace(/[/.]/g, "\\$&")}(/[^"']*)?["']`).test(all))).toEqual([]);
  });

  // Новый шрифт может приехать с обновлением: тогда он лежит в assets/fonts и
  // читается при запуске. В новый же APK (версия равна runtimeVersion) вшит каждый.
  it("на Android вшиты ровно те шрифты, которых ждёт запуск, — кроме приехавших с обновлением", () => {
    const fonts = (plugin("expo-font") as unknown as { android: { fonts: string[] } }).android.fonts;
    for (const font of fonts) expect(fs.existsSync(path.join(root, font))).toBe(true);
    const inApk = fonts.map(f => path.basename(f, ".ttf")).sort();
    const wanted = [.../useFonts\(\{([^}]*)\}/.exec(read("app/_layout.tsx"))![1].replace(/\.\.\.[\w.]+/g, "").matchAll(/\w+/g)].map(m => m[0]).sort();
    if (app.version === app.runtimeVersion) expect(inApk).toEqual(wanted);
    else expect(wanted.filter(name => !inApk.includes(name) && !fs.existsSync(path.join(root, "assets/fonts", `${name}.ttf`)))).toEqual([]);
  });

  it("первый кадр — уже со значками: их шрифта заставка ждёт вместе с буквами", () => {
    expect(read("app/_layout.tsx")).toMatch(/useFonts\(\{[^}]*\.\.\.Feather\.font,/);
  });
});

describe("свой плагин сборки", () => {
  const { repaintActivity } = require("../../plugins/with-real-phones") as { repaintActivity: (source: string) => string };
  const template = "package com.warehousepro.agent\nimport android.os.Build\n\nclass MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n  }\n}\n";

  it("цвета окна и системных кнопок — из темы приложения", () => {
    expect(plugin("./plugins/with-real-phones")).toEqual({
      light: { background: LightColors.bg.primary, accent: LightColors.accent.primary },
      dark: { background: DarkColors.bg.primary, accent: DarkColors.accent.primary },
    });
  });

  it("тема окна: чужое «затемнение» выключено, кнопки телефона видны и на Android 10–11", () => {
    const { ownTheme } = require("../../plugins/with-real-phones") as { ownTheme: (styles: object) => { resources: { style: { item: { _: string; $: Record<string, string> }[] }[] } } };
    const theme = () => ({ resources: { style: [{ $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" }, item: [{ _: "@color/colorPrimary", $: { name: "colorPrimary" } }] }] } });
    const items = (s: ReturnType<typeof ownTheme>) => s.resources.style[0].item.map(i => [i.$.name, i._, i.$["tools:targetApi"]]);
    const once = ownTheme(theme());
    expect(items(once)).toEqual([
      ["colorPrimary", "@color/colorPrimary", undefined],
      ["colorAccent", "@color/appAccent", undefined],
      ["android:forceDarkAllowed", "false", "29"],
      ["android:enforceNavigationBarContrast", "true", "29"],
    ]);
    // Второй раз — то же самое, а не ещё три строки.
    expect(items(ownTheme(once))).toHaveLength(4);
  });

  it("перекраска кнопок вставлена один раз и со своими импортами", () => {
    const once = repaintActivity(template);
    expect(once).toMatch(/^package com\.warehousepro\.agent\n\nimport android\.content\.res\.Configuration\n/);
    expect(once).toContain("class MainActivity : ReactActivity() {\n  override fun onConfigurationChanged(newConfig: Configuration) {");
    expect(once).toContain("isAppearanceLightNavigationBars = light");
    expect(repaintActivity(once)).toBe(once);
  });

  it("шаблон Expo сменился — останавливается сборка, а не пропадает перекраска", () => {
    expect(() => repaintActivity("package a\nclass MainActivity : SomethingElse() {\n")).toThrow("with-real-phones");
  });
});

describe("Android 11 и новее", () => {
  const { askAhead } = require("../../plugins/with-real-phones") as { askAhead: (manifest: object) => { queries: { intent: unknown[] }[] } };
  const action = (name: string) => ({ action: [{ $: { "android:name": name } }] });
  const SWITCH = "android.settings.LOCATION_SOURCE_SETTINGS";

  it("о выключателе геолокации система предупреждена заранее — тем же именем, каким его открывают", () => {
    expect(read("src/lib/outside.ts")).toContain(`Linking.sendIntent("${SWITCH}")`);
    const once = askAhead({ queries: [{ intent: [action("android.intent.action.VIEW")] }] });
    expect(once.queries).toEqual([{ intent: [action("android.intent.action.VIEW"), action(SWITCH)] }]);
    expect(askAhead(once)).toEqual(once);
    expect(askAhead({}).queries).toEqual([{ intent: [action(SWITCH)] }]);
  });
});

describe("первый запуск — на языке телефона", () => {
  /** Язык на экране входа ещё не выбирают: узбекский телефон встречал русским. */
  const first = (os: string, tags: { android?: string; ios?: string[] }) => {
    let lang = "";
    jest.isolateModules(() => {
      jest.doMock("react-native", () => ({
        Platform: { OS: os },
        I18nManager: { getConstants: () => ({ isRTL: false, localeIdentifier: tags.android }) },
        Settings: { get: (key: string) => (key === "AppleLanguages" ? tags.ios : undefined) },
      }));
      lang = (require("../i18n") as typeof import("../i18n")).currentLang();
      jest.dontMock("react-native");
    });
    return lang;
  };

  it.each([
    ["android", { android: "uz_UZ_#Latn" }, "uz"],
    ["android", { android: "ru_UZ" }, "ru"],
    ["android", {}, "ru"],
    ["ios", { ios: ["uz-Latn-UZ", "ru-UZ"] }, "uz"],
    ["ios", { ios: ["en-US"] }, "ru"],
    ["ios", {}, "ru"],
  ] as const)("%s %o → %s", (os, tags, lang) => { expect(first(os, tags as never)).toBe(lang); });
});

describe("планшет и складной телефон", () => {
  it("экран и шторка стоят колонкой посередине, а размеры в них считаются от неё, а не от окна", () => {
    for (const file of ["app/_layout.tsx", "src/components/kit/Sheet.tsx"]) expect(read(file)).toMatch(/width: "100%", maxWidth: CONTENT_MAX, alignSelf: "center"/);
    // Прямо у окна ширину спрашивают только те, кому нужно само окно.
    const byWindow = code.filter(f => /const \{[^}]*\bwidth\b[^}]*\} = useWindowDimensions\(\)|Dimensions\.get\(/.test(f.text)).map(f => f.file);
    expect(byWindow).toEqual([]);
  });
});

describe("старый Android без теней", () => {
  const surface = (os: string, version: number) => {
    let raised: { boxShadow: unknown[]; borderWidth?: number } = { boxShadow: [] };
    jest.isolateModules(() => {
      jest.doMock("react-native", () => ({ Platform: { OS: os, Version: version } }));
      raised = (require("../theme") as typeof import("../theme")).soft(false).raised;
      jest.dontMock("react-native");
    });
    return raised;
  };

  it("на Android 8 белую карточку обводит линия, с девятого — тень", () => {
    expect(surface("android", 27)).toMatchObject({ boxShadow: [], borderWidth: 1 });
    expect(surface("android", 28).boxShadow).toHaveLength(2);
    expect(surface("android", 28).borderWidth).toBeUndefined();
    expect(surface("ios", 17).boxShadow).toHaveLength(2);
  });
});

describe("ключ входа не расшифровывают на каждый запрос", () => {
  function fresh(value: string | null) {
    const disk = { value };
    const store = {
      getItemAsync: jest.fn(async (_key: string): Promise<string | null> => disk.value),
      setItemAsync: jest.fn(async (_key: string, next: string) => { disk.value = next; }),
      deleteItemAsync: jest.fn(async (_key: string) => { disk.value = null; }),
    };
    return { store, key: remembering(store, "session_token") };
  }

  it("десять запросов подряд — одно чтение; остальные записи идут мимо", async () => {
    const { store, key } = fresh("A");
    expect(await Promise.all(Array.from({ length: 10 }, () => key.getItemAsync("session_token")))).toEqual(Array(10).fill("A"));
    expect(store.getItemAsync).toHaveBeenCalledTimes(1);
    await key.getItemAsync("cached_user");
    await key.getItemAsync("cached_user");
    expect(store.getItemAsync).toHaveBeenCalledTimes(3);
  });

  it("новый ключ виден сразу, стёртый — тоже: после выхода прежним не представиться", async () => {
    const { key } = fresh("A");
    await key.getItemAsync("session_token");
    await key.setItemAsync("session_token", "B");
    expect(await key.getItemAsync("session_token")).toBe("B");
    await key.deleteItemAsync("session_token");
    expect(await key.getItemAsync("session_token")).toBeNull();
  });

  it("не прочиталось или пусто — спросим снова, а не запомним неудачу", async () => {
    const { store, key } = fresh(null);
    store.getItemAsync.mockRejectedValueOnce(new Error("Keystore"));
    await expect(key.getItemAsync("session_token")).rejects.toThrow("Keystore");
    expect(await key.getItemAsync("session_token")).toBeNull();
    store.getItemAsync.mockResolvedValueOnce("A");
    expect(await key.getItemAsync("session_token")).toBe("A");
  });

  it("читали, пока писался новый, — старый в памяти не остаётся", async () => {
    const { store, key } = fresh("A");
    let write!: () => void;
    store.setItemAsync.mockImplementationOnce(() => new Promise<undefined>(r => { write = () => r(undefined); }) as never);
    const saving = key.setItemAsync("session_token", "B");
    expect(await key.getItemAsync("session_token")).toBe("A");
    store.getItemAsync.mockResolvedValue("B");
    write();
    await saving;
    expect(await key.getItemAsync("session_token")).toBe("B");
  });
});

describe("телефон знает тему приложения", () => {
  const told = jest.fn();
  let system: "light" | "dark" = "light";
  beforeAll(() => {
    Object.assign(Appearance, { setColorScheme: told });
    jest.spyOn(Appearance, "getColorScheme").mockImplementation(() => system);
  });
  beforeEach(() => { told.mockClear(); });
  const theme = () => useThemeStore.getState();

  it("тёмное приложение на светлом телефоне — и системные окна тёмные", () => {
    theme().applyBranding("dark", null);
    expect(told.mock.calls).toEqual([["dark"]]);
    expect(theme().isDark).toBe(true);
    // Тот же бренд пришёл ещё раз — ни телефону говорить, ни приложение перерисовывать незачем.
    const { colors } = theme();
    theme().applyBranding("dark", null);
    expect(told).toHaveBeenCalledTimes(1);
    expect(theme().colors).toBe(colors);
  });

  it("«как в телефоне» — телефону возвращается его собственная", () => {
    theme().applyBranding("auto", null);
    expect(told.mock.calls).toEqual([["unspecified"]]);
    expect(theme().isDark).toBe(false);
    system = "dark";
    theme().applyBranding("auto", null);
    expect(theme().isDark).toBe(true);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("человек переключил сам", () => {
    theme().setTheme("light");
    expect(theme().isDark).toBe(false);
    expect(told.mock.calls).toEqual([["light"]]);
  });
});

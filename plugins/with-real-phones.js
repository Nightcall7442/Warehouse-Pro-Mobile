/**
 * Android-телефоны как они есть: чего шаблон Expo не настраивает, а app.json не умеет.
 *
 * Посмотреть, что выходит, не собирая: npx expo prebuild --platform android --no-install
 * в отдельной копии проекта. Настройки сверяет src/__tests__/real-phones.test.ts.
 */
const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidManifest, withAndroidStyles, withGradleProperties, withMainActivity } = require("expo/config-plugins");

/** Настоящие телефоны. x86 нужен только эмулятору, а вёз его каждый — почти половину установочного файла. */
const ARCHITECTURES = "armeabi-v7a,arm64-v8a";

const setProperty = (list, key, value) => [...list.filter(p => !(p.type === "property" && p.key === key)), { type: "property", key, value }];

function onlyPhones(config) {
  return withGradleProperties(config, c => {
    c.modResults = setProperty(c.modResults, "reactNativeArchitectures", ARCHITECTURES);
    return c;
  });
}

/**
 * Цвета окна: пустой фон до первого кадра и то, чем система красит своё — кнопки
 * в её вопросах, курсор и маркеры выделения в полях. Без этого — бирюза шаблона.
 */
function windowColors(config, { light, dark }) {
  const paint = (withColors, side) => next => withColors(next, c => {
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: "activityBackground", value: side.background });
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: "appAccent", value: side.accent });
    return c;
  });
  return paint(withAndroidColorsNight, dark)(paint(withAndroidColors, light)(config));
}

const THEME = [
  ["colorAccent", "@color/appAccent"],
  // MIUI, HyperOS и ColorOS «затемняют» чужие программы сами: белое сереет, свои
  // цвета выворачиваются. У нас тёмная тема своя — просим не трогать.
  ["android:forceDarkAllowed", "false", "29"],
  // Кнопки «назад» и «домой» видны на любом экране. Библиотека заставки на
  // Android 10 и 11 это выключает и назад не включает — а React Native красит
  // кнопки, только когда включено: в светлой теме они были белыми на белом.
  ["android:enforceNavigationBarContrast", "true", "29"],
];

/** Чего в теме окна нет у шаблона. */
const ownTheme = styles => THEME.reduce((all, [name, value, targetApi]) => AndroidConfig.Styles.assignStylesValue(all, { add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name, value, targetApi }), styles);

function ownStyles(config) {
  return withAndroidStyles(config, c => {
    c.modResults = ownTheme(c.modResults);
    return c;
  });
}

const CLASS = "class MainActivity : ReactActivity() {\n";
const PACKAGE = /^(package [^\n]+\n)/;
const IMPORTS = ["android.content.res.Configuration", "android.graphics.Color", "androidx.core.view.WindowCompat"];
/*
  Кнопки «назад» и «домой» система красит один раз, при открытии, — под тему
  телефона. Приложение тёмное, телефон светлый — внизу белая полоса, а кнопки на
  ней тёмные. Когда приложение называет свою тему (store/theme.ts), система
  зовёт onConfigurationChanged — здесь полоса и перекрашивается.
*/
const REPAINT = `  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    val night = (newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    // До Android 8 тёмных кнопок не бывает — там полоса всегда тёмная.
    val light = !night && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
    WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = light
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      @Suppress("DEPRECATION")
      window.navigationBarColor = if (light) Color.argb(0xe6, 0xff, 0xff, 0xff) else Color.argb(0x80, 0x1b, 0x1b, 0x1b)
    }
  }

`;

function repaintActivity(source) {
  if (source.includes("isAppearanceLightNavigationBars")) return source;
  // Шаблон сменился — пусть остановится сборка, а не пропадёт перекраска.
  if (!source.includes(CLASS) || !PACKAGE.test(source)) throw new Error("with-real-phones: MainActivity не такая, как ждали, — поправьте plugins/with-real-phones.js");
  const missing = IMPORTS.filter(name => !source.includes(`import ${name}\n`)).map(name => `import ${name}\n`).join("");
  return source.replace(PACKAGE, `$1\n${missing}`).replace(CLASS, CLASS + REPAINT);
}

function barButtons(config) {
  return withMainActivity(config, c => {
    c.modResults.contents = repaintActivity(c.modResults.contents.replace(/\r\n/g, "\n"));
    return c;
  });
}

/*
  Экран «Геолокация» самого телефона (src/lib/outside.ts). С Android 11 система
  говорит «открыть нечем» про всё, о чём программа не предупредила заранее, —
  и кнопка «Включить геолокацию» вела не к выключателю, а на страницу программы.
*/
const LOCATION_SWITCH = "android.settings.LOCATION_SOURCE_SETTINGS";

function askAhead(manifest) {
  const queries = manifest.queries?.[0] ?? {};
  const others = (queries.intent ?? []).filter(i => i.action?.[0]?.$["android:name"] !== LOCATION_SWITCH);
  return { ...manifest, queries: [{ ...queries, intent: [...others, { action: [{ $: { "android:name": LOCATION_SWITCH } }] }] }, ...(manifest.queries ?? []).slice(1)] };
}

function locationSwitch(config) {
  return withAndroidManifest(config, c => {
    c.modResults.manifest = askAhead(c.modResults.manifest);
    return c;
  });
}

module.exports = (config, props) => locationSwitch(barButtons(ownStyles(windowColors(onlyPhones(config), props))));
module.exports.repaintActivity = repaintActivity;
module.exports.askAhead = askAhead;
module.exports.ownTheme = ownTheme;

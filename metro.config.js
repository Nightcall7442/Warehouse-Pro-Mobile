const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Fix EXPO_ROUTER_APP_ROOT error in monorepo setups
config.resolver.unstable_enablePackageExports = false;

/*
  Первым в сборке, раньше самой React Native: кому говорить о переменах экрана, её
  рисовальщик спрашивает один раз — когда загружается (src/lib/draw-again.ts).
*/
const first = config.serializer.getModulesRunBeforeMainModule;
config.serializer.getModulesRunBeforeMainModule = entry => [require.resolve("./src/lib/draw-again.ts"), ...first(entry)];

module.exports = config;

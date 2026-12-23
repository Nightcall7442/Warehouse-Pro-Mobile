/**
 * Тестовый двойник react-native-worklets.
 *
 * Настоящий пакет на первой строке просит родной модуль, а набор гоняется в
 * jsdom, где вместо react-native стоит react-native-web. Готовые заглушки
 * самого пакета падают там же: они рассчитаны на родной пресет. Здесь — только
 * то, чем пользуется приложение: «позвать на другом потоке» = «позвать сразу».
 */
const call = (fn, ...args) => { fn(...args); };

module.exports = {
  __esModule: true,
  scheduleOnRN: call,
  scheduleOnUI: call,
  runOnJS: fn => (...args) => fn(...args),
  runOnUI: fn => (...args) => fn(...args),
};

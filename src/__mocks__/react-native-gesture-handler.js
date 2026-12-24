/**
 * Тестовый двойник react-native-gesture-handler: жестов в jsdom нет, поэтому
 * обёртки показывают содержимое, а цепочка Gesture.Pan()… ничего не делает.
 */
const React = require("react");
const RN = require("react-native");

const chain = () => new Proxy({}, {
  get: (_t, key) => (key === "$$typeof" || key === "then" || key === "toJSON" ? undefined : () => chain()),
});

module.exports = {
  __esModule: true,
  Gesture: new Proxy({}, { get: () => () => chain() }),
  GestureDetector: ({ children }) => children,
  GestureHandlerRootView: ({ children, style }) => React.createElement(RN.View, { style }, children),
  ScrollView: RN.ScrollView,
  FlatList: RN.FlatList,
  State: {},
};

/** Строка со смахиванием в тестах: сама строка и её кнопки — сразу рядом. */
const React = require("react");
const RN = require("react-native");

const Swipeable = React.forwardRef(({ children, renderRightActions, renderLeftActions }, ref) => {
  const methods = { close: () => {}, openLeft: () => {}, openRight: () => {}, reset: () => {} };
  React.useImperativeHandle(ref, () => methods);
  return React.createElement(RN.View, null,
    renderLeftActions ? renderLeftActions({ get: () => 0 }, { get: () => 0 }, methods) : null,
    children,
    renderRightActions ? renderRightActions({ get: () => 0 }, { get: () => 0 }, methods) : null,
  );
});
Swipeable.displayName = "Swipeable";

module.exports = { __esModule: true, default: Swipeable };

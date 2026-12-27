/**
 * Тестовый двойник react-native-reanimated.
 *
 * Анимации в тестах заканчиваются мгновенно: withTiming/withSpring отдают
 * конечное значение и сразу зовут обратный вызов. Так экран в тесте — это
 * экран ПОСЛЕ анимации, то есть то, что человек видит и нажимает.
 */
const React = require("react");
const RN = require("react-native");

const plain = Component => {
  const Fake = React.forwardRef((props, ref) => {
    const { entering, exiting, layout, animatedProps, ...rest } = props;
    return React.createElement(Component, { ...rest, ...(animatedProps || {}), ref });
  });
  Fake.displayName = "Animated";
  return Fake;
};

/** Кто смотрит на общие значения: записали новое — проверены все, как на настоящем потоке отрисовки. */
const watchers = new Set();
const put = (box, next) => {
  if (Object.is(box.v, next)) return;
  box.v = next;
  for (const look of [...watchers]) look();
};

function useAnimatedReaction(prepare, react) {
  const latest = React.useRef(null);
  latest.current = { prepare, react };
  React.useEffect(() => {
    let was = null;
    const look = () => { const before = was; was = latest.current.prepare(); latest.current.react(was, before); };
    look();
    watchers.add(look);
    return () => { watchers.delete(look); };
  }, []);
}

function useSharedValue(initial) {
  const ref = React.useRef(null);
  if (!ref.current) {
    const box = { v: initial };
    ref.current = {
      get: () => box.v,
      set: next => { put(box, typeof next === "function" ? next(box.v) : next); },
      get value() { return box.v; },
      set value(next) { put(box, next); },
      addListener: () => {}, removeListener: () => {}, modify: fn => { put(box, fn(box.v)); },
    };
  }
  return ref.current;
}

const settle = (to, _config, done) => { if (typeof done === "function") done(true); return to; };
const last = (...values) => values[values.length - 1];

const interpolate = (x, input, output, extra) => {
  const clamp = extra === "clamp" || (extra && (extra.extrapolateLeft === "clamp" || extra.extrapolateRight === "clamp"));
  let i = 0;
  while (i < input.length - 2 && x > input[i + 1]) i++;
  const span = input[i + 1] - input[i] || 1;
  let k = (x - input[i]) / span;
  if (clamp) k = Math.min(1, Math.max(0, k));
  return output[i] + (output[i + 1] - output[i]) * k;
};

/** FadeIn.duration(200).delay(40) и всё, что так же нанизывается. */
const chain = () => new Proxy(function chainable() {}, {
  get: (_t, key) => (key === "$$typeof" || key === "then" ? undefined : () => chain()),
  apply: () => chain(),
});

const line = t => t;
const Easing = new Proxy({}, { get: (_t, key) => (key === "linear" ? line : () => line) });

const Animated = {
  View: plain(RN.View),
  Text: plain(RN.Text),
  Image: plain(RN.Image),
  ScrollView: plain(RN.ScrollView),
  FlatList: plain(RN.FlatList),
  createAnimatedComponent: plain,
};

module.exports = {
  __esModule: true,
  default: Animated,
  ...Animated,
  useSharedValue,
  useAnimatedStyle: fn => fn() || {},
  useAnimatedProps: fn => fn() || {},
  useDerivedValue: fn => ({ get: fn, get value() { return fn(); } }),
  useAnimatedReaction,
  useAnimatedRef: () => React.useRef(null),
  useAnimatedScrollHandler: h => e => {
    const on = typeof h === "function" ? h : h.onScroll;
    if (on) on(e.nativeEvent || e, {});
  },
  useReducedMotion: () => false,
  withTiming: settle,
  withSpring: settle,
  withDecay: () => 0,
  withDelay: (_ms, value) => value,
  withRepeat: value => value,
  withSequence: last,
  cancelAnimation: () => {},
  interpolate,
  interpolateColor: (_x, _in, output) => output[0],
  Extrapolation: { CLAMP: "clamp", EXTEND: "extend", IDENTITY: "identity" },
  ReduceMotion: { System: "system", Always: "always", Never: "never" },
  Easing,
  cubicBezier: (a, b, c, d) => `cubic-bezier(${a}, ${b}, ${c}, ${d})`,
  runOnJS: fn => (...args) => fn(...args),
  runOnUI: fn => (...args) => fn(...args),
  scrollTo: () => {},
  measure: () => null,
  FadeIn: chain(), FadeOut: chain(), FadeInDown: chain(), FadeInUp: chain(), FadeOutUp: chain(), FadeOutDown: chain(),
  SlideInUp: chain(), SlideOutUp: chain(), SlideInDown: chain(), SlideOutDown: chain(), ZoomIn: chain(), ZoomOut: chain(),
  LinearTransition: chain(),
};

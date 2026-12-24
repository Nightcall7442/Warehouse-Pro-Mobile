const { transform } = require('jest-expo/jest-preset');

/*
  React Compiler — как в сборке (app.json, experiments.reactCompiler): проверки
  гоняют тот же код, что едет в телефон, а не его необработанную копию.
*/
const CODE = '\\.[jt]sx?$';
const [babel, options] = transform[CODE];

module.exports = {
  preset: 'jest-expo',
  transform: { ...transform, [CODE]: [babel, { ...options, caller: { ...options.caller, supportsReactCompiler: true } }] },
  testEnvironment: 'jsdom',
  // Заглушки нативных модулей Expo — причина объяснена в самом файле.
  setupFiles: ['<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|react-native-reanimated|react-native-gesture-handler|react-native-maps|expo-.*|@expo/.*|sentry-expo)'
  ],
  moduleNameMapper: {
    '^react-native$': '<rootDir>/node_modules/react-native-web/dist/cjs/index.js',
    // Движение и жесты: родной части в jsdom нет — двойники в src/__mocks__.
    '^react-native-reanimated$': '<rootDir>/src/__mocks__/react-native-reanimated.js',
    '^react-native-worklets$': '<rootDir>/src/__mocks__/react-native-worklets.js',
    '^react-native-gesture-handler$': '<rootDir>/src/__mocks__/react-native-gesture-handler.js',
    '^react-native-gesture-handler/ReanimatedSwipeable$': '<rootDir>/src/__mocks__/reanimated-swipeable.js',
  },
  testPathIgnorePatterns: ['/node_modules/', '/__mocks__/'],
};

jest.mock('../store/theme', () => ({
  useThemeColors: () => ({
    bg: { card: '#fff', elevated: '#f0f0f0', input: '#e0e0e0', primary: '#000' },
    text: { primary: '#000', secondary: '#666', muted: '#999' },
    border: { default: '#ddd', subtle: '#eee' },
    brand: { primary: '#3b6fe0', primaryDim: '#e8edf8', primaryLight: '#5b8cf0' },
    accent: { primary: '#3b6fe0', success: '#34c473', warning: '#d4973a', danger: '#d45050', info: '#3b6fe0' },
    status: {
      success: '#34c473', warning: '#d4973a', danger: '#d45050', info: '#3b6fe0',
      successDim: '#e8f8f0', warningDim: '#fdf0e0', dangerDim: '#fde8e8', infoDim: '#e8edf8',
    },
  }),
  useThemeStore: (pick = (s: object): unknown => s) => pick({ isDark: false }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Card } from '../components/ui';

describe('Card', () => {
  it('renders children', () => {
    render(<Card><span>Hello</span></Card>);
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { container } = render(<Card onPress={onPress}><span>Tap me</span></Card>);
    const button = container.querySelector('[role="button"]') || container.querySelector('div');
    fireEvent.click(button!);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

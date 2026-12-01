import { Platform } from 'react-native';
import { AppFonts } from '@/theme/typography';

export const Typography = {
  fontFamilies: {
    display: AppFonts.regular,
    body: AppFonts.regular,
    mono: Platform.select({ ios: 'ui-monospace', android: 'monospace', default: 'monospace' }),
  },
  fontSizes: {
    xs: 10,
    sm: 11.5,
    md: 12.5,
    base: 13,
    lg: 15,
    xl: 18,
    xxl: 22,
  },
  lineHeights: {
    xs: 14,
    sm: 16,
    md: 18,
    base: 19,
    lg: 22,
    xl: 24,
    xxl: 28,
  },
  fontWeights: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  xxxxl: 40,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 22,
  xxl: 28,
  full: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;


export const Colors = {
  // Brand Colors
  orange: '#F47B20',
  purple: 'purple',
  orangeLight: '#FFF0E5',
  orangeDark: '#D4610A',
  primary: '#111827',
  
  teal: '#0D6E6E',
  tealLight: '#E6F4F4',
  tealDark: '#094F4F',
  
  // Neutrals
  dark: '#111827',
  dark2: '#1F2937',
  dark3: '#374151',
  gray: '#6B7280',
  grayLight: '#9CA3AF',
  border: '#E5E7EB',
  bg: '#F9FAFB',
  white: '#FFFFFF',
  
  // Status Colors
  green: '#059669',
  greenLight: '#ECFDF5',
  red: '#DC2626',
  redLight: '#FEF2F2',
  yellow: '#D97706',
  yellowLight: '#FFFBEB',
  yellowDark: '#D4610A',
  blue: '#2563EB',
  blueLight: '#EFF6FF',
};

// React Native handles shadows differently than web CSS.
// We have to define iOS shadows and Android elevation separately.
export const Shadows = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2, // Android
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 40,
    elevation: 8,
  },
};

export const Layout = {
  radius: 12,
  radiusSm: 8,
  radiusLg: 16,
  padding: 20,
};
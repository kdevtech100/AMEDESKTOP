import { Dimensions } from 'react-native';

const { width, height } = Dimensions.get('window');

export default {
  window: {
    width,
    height,
  },
  isSmallDevice: width < 375,
  // Helper to get percentage of screen
  hp: (percentage: number) => (height * percentage) / 100,
  wp: (percentage: number) => (width * percentage) / 100,
};
import type { UserPreferences } from '../types/lifeos';

export function getMaxCardSurface(cardStyle: UserPreferences['cardStyle'] = 'bordered'): string {
  if (cardStyle === 'flat') {
    return 'bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615]/25 dark:border-[#49423A]';
  }
  if (cardStyle === 'elevated') {
    return 'bg-[#FFFDF8] dark:bg-[#1C1917] max-card';
  }
  return 'bg-[#FFFDF8] dark:bg-[#1C1917] max-card';
}

export const MAX_JEWEL_WASHES = [
  'bg-[#EEF2FF] dark:bg-[#1A2038]', // Cobalt wash
  'bg-[#FFF4D6] dark:bg-[#272011]', // Marigold wash
  'bg-[#E7F8F0] dark:bg-[#12261D]', // Emerald wash
  'bg-[#FFEBE5] dark:bg-[#2B1713]', // Coral wash
  'bg-[#F3EBFF] dark:bg-[#211730]', // Plum wash
] as const;

export const MAX_JEWEL_HEX = ['#2446F5', '#EA4C2B', '#F4A900', '#0E8A5E', '#7C2AE8'] as const;

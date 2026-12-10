import type { UserPreferences } from '../types/lifeos';

export function getMaxCardSurface(cardStyle: UserPreferences['cardStyle'] = 'bordered'): string {
  if (cardStyle === 'flat') {
    return 'bg-[#ECF0F7] dark:bg-[#232832] max-card-flat';
  }
  if (cardStyle === 'elevated') {
    return 'bg-[#ECF0F7] dark:bg-[#232832] max-card-deep';
  }
  return 'bg-[#ECF0F7] dark:bg-[#232832] max-card';
}

export const MAX_JEWEL_WASHES = [
  'bg-[#E4EAF8] dark:bg-[#242B3D]', // Soft Cobalt Neumorphic Tint
  'bg-[#F3EDE0] dark:bg-[#2C2822]', // Soft Amber Neumorphic Tint
  'bg-[#E0F0EC] dark:bg-[#1E2E2B]', // Soft Emerald Neumorphic Tint
  'bg-[#F4E6E6] dark:bg-[#312326]', // Soft Coral Neumorphic Tint
  'bg-[#EBE5F6] dark:bg-[#292338]', // Soft Plum Neumorphic Tint
] as const;

export const MAX_JEWEL_HEX = ['#2446F5', '#E04628', '#D99300', '#0E8A5E', '#7C2AE8'] as const;

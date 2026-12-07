import type { HabitTemplate } from '../types/lifeos';
import { HABIT_TEMPLATES_PART_1 } from './habitTemplatesPart1';
import { HABIT_TEMPLATES_PART_2 } from './habitTemplatesPart2';

export const HABIT_TEMPLATES: HabitTemplate[] = [
  ...HABIT_TEMPLATES_PART_1,
  ...HABIT_TEMPLATES_PART_2,
];

export const HABIT_CATEGORIES: string[] = [
  'Fitness and Exercise',
  'Running and Endurance',
  'Strength Training and Gym',
  'Health and Wellness',
  'Sleep and Recovery',
  'Nutrition',
  'Hydration',
  'Mental Wellness',
  'Meditation and Mindfulness',
  'Productivity',
  'Deep Work and Focus',
  'Learning and Education',
  'Reading and Knowledge',
  'Programming and Technology',
  'English and Communication',
  'Personal Development',
  'Discipline and Consistency',
  'Financial Growth',
  'Creativity and Hobbies',
  'Social Skills',
  'Organization and Cleanliness',
  'Digital Wellbeing',
  'Morning Routines',
  'Evening Routines',
  'Career Development',
  'Academic Improvement',
  'Self-reflection and Journaling',
];

export const HABIT_COLLECTIONS: string[] = [
  'All',
  'Recommended',
  'Popular',
  'Beginner-Friendly',
  'Advanced Habits',
  'Quick Habits',
  'Fitness Collection',
  'Study Collection',
  'Productivity Collection',
  'Wellness Collection',
  'Recently Viewed',
  'Favourites',
];

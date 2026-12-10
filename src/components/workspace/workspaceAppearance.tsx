import React from 'react';
import {
  BookOpen,
  Calendar,
  Code2,
  Compass,
  Database,
  Dumbbell,
  FileText,
  Folder,
  GraduationCap,
  Heart,
  Home,
  Kanban,
  Layers,
  Lightbulb,
  Repeat,
  Sparkles,
  Sun,
  Target,
  Users,
  Wallet,
} from 'lucide-react';

export const WORKSPACE_ICONS: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  file: { label: 'Page', icon: FileText },
  home: { label: 'Home', icon: Home },
  layers: { label: 'Workspace', icon: Layers },
  target: { label: 'Goal', icon: Target },
  book: { label: 'Book', icon: BookOpen },
  code: { label: 'Code', icon: Code2 },
  sparkles: { label: 'Ideas', icon: Sparkles },
  calendar: { label: 'Schedule', icon: Calendar },
  wallet: { label: 'Finance', icon: Wallet },
  graduation: { label: 'Study', icon: GraduationCap },
  heart: { label: 'Health', icon: Heart },
  kanban: { label: 'Board', icon: Kanban },
  database: { label: 'Database', icon: Database },
  lightbulb: { label: 'Insight', icon: Lightbulb },
  folder: { label: 'Folder', icon: Folder },
  compass: { label: 'Explore', icon: Compass },
  repeat: { label: 'Habit', icon: Repeat },
  users: { label: 'People', icon: Users },
  dumbbell: { label: 'Fitness', icon: Dumbbell },
  sun: { label: 'Today', icon: Sun },
};

export function WorkspaceIcon({
  name,
  className = 'w-4 h-4',
}: {
  name?: string;
  className?: string;
}) {
  const entry = (name && WORKSPACE_ICONS[name]) || WORKSPACE_ICONS.file;
  const Icon = entry.icon;
  return <Icon className={className} />;
}

export const COVER_PRESETS: { id: string; label: string; style: React.CSSProperties }[] = [
  { id: '', label: 'None', style: {} },
  {
    id: 'gradient:marigold',
    label: 'Warm Marigold',
    style: { background: 'linear-gradient(120deg, #FFF4D6 0%, #F4A900 55%, #EA4C2B 100%)' },
  },
  {
    id: 'gradient:cobalt',
    label: 'Cobalt Editorial',
    style: { background: 'linear-gradient(120deg, #E4EAF8 0%, #2446F5 65%, #1A2130 100%)' },
  },
  {
    id: 'gradient:emerald',
    label: 'Archival Emerald',
    style: { background: 'linear-gradient(120deg, #E0F0EC 0%, #0E8A5E 65%, #064E3B 100%)' },
  },
  {
    id: 'gradient:plum',
    label: 'Plum Studio',
    style: { background: 'linear-gradient(120deg, #EBE5F6 0%, #7C2AE8 65%, #2E1065 100%)' },
  },
  {
    id: 'gradient:ink',
    label: 'Charcoal Paper',
    style: { background: 'linear-gradient(120deg, #E8EDF5 0%, #5C6678 55%, #1A2130 100%)' },
  },
];

export function getCoverStyle(coverUrl?: string): React.CSSProperties | null {
  if (!coverUrl) return null;
  const preset = COVER_PRESETS.find((c) => c.id === coverUrl);
  if (preset && preset.id) return preset.style;
  if (/^https?:\/\//i.test(coverUrl)) {
    return {
      backgroundImage: `url("${coverUrl.replace(/"/g, '%22')}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return null;
}

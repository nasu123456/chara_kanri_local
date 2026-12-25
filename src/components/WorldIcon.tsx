import type { ComponentType } from 'react';
import {
  Flag,
  Map as MapIcon,
  Building2,
  Users,
  BookOpen,
  Globe,
  Compass,
  Mountain,
  Crown,
  Sparkles,
  ScrollText,
  Landmark,
} from 'lucide-react';

type IconComponent = ComponentType<{ className?: string }>;

export const WORLD_ICON_OPTIONS: Array<{
  name: string;
  label: string;
  Icon: IconComponent;
}> = [
  { name: 'flag', label: '国・旗', Icon: Flag },
  { name: 'map', label: '地域・地図', Icon: MapIcon },
  { name: 'building', label: '都市・建物', Icon: Building2 },
  { name: 'landmark', label: '史跡・施設', Icon: Landmark },
  { name: 'mountain', label: '自然・地形', Icon: Mountain },
  { name: 'compass', label: '方角・海域', Icon: Compass },
  { name: 'users', label: '組織・集団', Icon: Users },
  { name: 'crown', label: '王室・勢力', Icon: Crown },
  { name: 'book', label: '用語・設定', Icon: BookOpen },
  { name: 'scroll', label: '歴史・伝承', Icon: ScrollText },
  { name: 'sparkles', label: '魔法・技術', Icon: Sparkles },
  { name: 'globe', label: '世界全体', Icon: Globe },
];

const ICON_MAP: Record<string, IconComponent> = Object.fromEntries(
  WORLD_ICON_OPTIONS.map((item) => [item.name, item.Icon])
);

interface WorldIconProps {
  name: string;
  className?: string;
}

export default function WorldIcon({ name, className = 'w-4 h-4' }: WorldIconProps) {
  const Icon = ICON_MAP[name] ?? Globe;
  return <Icon className={className} />;
}

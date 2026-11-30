import {
  BarChart3,
  Bell,
  CreditCard,
  FileDown,
  GitCompareArrows,
  Globe,
  History,
  ListChecks,
  Palette,
  Plug,
  ScanSearch,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ServiceItem } from '@/lib/services';

const ICONS: Record<ServiceItem['icon'], LucideIcon> = {
  scan: ScanSearch,
  list: ListChecks,
  file: FileDown,
  users: Users,
  globe: Globe,
  history: History,
  plug: Plug,
  chart: BarChart3,
  card: CreditCard,
  compare: GitCompareArrows,
  bell: Bell,
  palette: Palette,
};

export function ServiceIcon({
  name,
  className,
}: {
  name: ServiceItem['icon'];
  className?: string;
}) {
  const Icon = ICONS[name];
  return <Icon className={className} aria-hidden />;
}

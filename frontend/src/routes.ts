import type { NavSection } from './types';

export interface RouteMeta {
  section: NavSection;
  path: string;
  title: string;
  aliases?: string[];
}

export const APP_ROUTES: RouteMeta[] = [
  {
    section: 'today',
    path: '/today',
    title: "Today's Plan · DAT Practice Lab",
  },
  {
    section: 'insights',
    path: '/insights',
    title: 'Readiness & Insights · DAT Practice Lab',
    aliases: ['/analytics'],
  },
  {
    section: 'calendar',
    path: '/calendar',
    title: 'Study Calendar · DAT Practice Lab',
  },
  {
    section: 'generate',
    path: '/practice',
    title: 'Practice Studio · DAT Practice Lab',
  },
  {
    section: 'simulator',
    path: '/mocks',
    title: '1-Hr Mocks · DAT Practice Lab',
  },
  {
    section: 'part_a',
    path: '/part-a',
    title: 'Part A CBT · DAT Practice Lab',
  },
  {
    section: 'current_gk',
    path: '/current-gk',
    title: 'Current GK 2026–27 · DAT Practice Lab',
  },
  {
    section: 'history',
    path: '/history',
    title: 'My Log & Sketchbook · DAT Practice Lab',
    aliases: ['/log'],
  },
  {
    section: 'forecast_2027',
    path: '/dna',
    title: 'NID 2026 DNA & Sheets · DAT Practice Lab',
    aliases: ['/forecast'],
  },
  {
    section: 'bank',
    path: '/bank',
    title: 'Question Bank · DAT Practice Lab',
  },
  {
    section: 'visual_library',
    path: '/visual-library',
    title: 'Visual Library · DAT Practice Lab',
  },
];

const BY_SECTION = new Map<NavSection, RouteMeta>(
  APP_ROUTES.map((route) => [route.section, route])
);

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim().replace(/\/+$/, '').toLowerCase();
  return trimmed || '/';
}

export function getRoutePath(section: NavSection): string {
  return BY_SECTION.get(section)?.path || '/today';
}

export function getRouteMeta(section: NavSection): RouteMeta {
  return BY_SECTION.get(section) || APP_ROUTES[0];
}

export function matchRouteMeta(pathname: string): RouteMeta | null {
  const norm = normalizePathname(pathname);
  for (const route of APP_ROUTES) {
    if (route.path === norm) return route;
    if (route.aliases?.includes(norm)) return route;
  }
  return null;
}

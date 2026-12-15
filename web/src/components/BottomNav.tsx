import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BookOpen, RotateCcw, Search, LineChart } from 'lucide-react';
import { useReviewStore } from '@/stores/reviewStore';
import { useTranslation } from '@/stores/languageStore';

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const pendingCount = useReviewStore((state) => state.pendingCount);
  const { t } = useTranslation();

  const isBelajarActive =
    location.pathname === '/' ||
    location.pathname.startsWith('/belajar') ||
    location.pathname.startsWith('/study-session');

  const navItems = [
    { to: '/', label: t.nav.belajar, icon: BookOpen, isActive: isBelajarActive },
    {
      to: '/review',
      label: t.nav.review,
      icon: RotateCcw,
      badge: pendingCount > 0 ? pendingCount : null,
      isActive: location.pathname.startsWith('/review'),
    },
    { to: '/jisho', label: t.nav.jisho, icon: Search, isActive: location.pathname.startsWith('/jisho') },
    { to: '/progress', label: t.nav.statistik, icon: LineChart, isActive: location.pathname.startsWith('/progress') },
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-nav border-t border-[#E4DBCC] dark:border-[#2D2A23] pb-[env(safe-area-inset-bottom,0px)]">
      <div className="max-w-md md:max-w-2xl mx-auto grid grid-cols-4 px-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 pt-2.5 pb-2 transition-colors ${
                active
                  ? 'text-ink dark:text-[#F1ECE2] font-semibold'
                  : 'text-muted dark:text-[#847C6E] hover:text-ink dark:hover:text-[#F1ECE2] font-medium'
              }`}
            >
              {/* Active tab: a short marigold highlighter stroke on the top edge */}
              <span
                className={`absolute top-0 h-[3px] w-8 rounded-b-full bg-amber-400 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`}
              />
              <span className="relative">
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-3 bg-rose-600 text-white text-[9px] font-bold px-1 rounded-full min-w-[16px] h-4 flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] leading-none">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
};

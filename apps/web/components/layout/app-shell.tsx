'use client';

import { usePathname } from 'next/navigation';

import { getAppTabs } from '../../lib/navigation';
import { useLiteMode } from '../../lib/use-lite-mode';
import { useAuthStore } from '../../store/auth-store';
import { GlassToaster } from '../liquid-glass/glass-toast';
import { Garland } from '../season/new-year-decor';
import { AmbientBackground } from './ambient-background';
import { AuthStateBanner } from './auth-state-banner';
import { BottomNavigation } from './bottom-navigation';
import { DesktopSidebar } from './desktop-sidebar';
import { Header } from './header';
import { LoginScreen } from './login-screen';
import { LiteSwitch, MarketplacesSection, SiteFooter, ToTopButton } from './site-footer';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const status = useAuthStore((state) => state.status);
  const staffRole = useAuthStore((state) => state.user?.staffRole);
  const tabs = getAppTabs(staffRole);
  const activeTab = tabs.find((tab) => pathname?.startsWith(tab.href)) ?? tabs[0];
  const { lite, ready, toggle: toggleLite } = useLiteMode();

  // Legal pages open for everyone (links from the bot, BotFather, login screen).
  const isPublicPage = pathname === '/terms' || pathname === '/privacy';
  if (status === 'needs-login' && isPublicPage) {
    return (
      <div className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] lg:px-8 lg:pt-12">
        {children}
      </div>
    );
  }

  // Browser visitor without a session — show the Telegram login gate instead
  // of the app chrome.
  if (status === 'needs-login') {
    return <LoginScreen />;
  }

  return (
    <div className="relative isolate lg:flex">
      {/* Brand liquid glow behind everything (desktop only, off in Lite). */}
      {ready && !lite ? <AmbientBackground /> : null}

      {/* Desktop-only extras from leanhustle.net: Lite switch, to-top. */}
      <div className="fixed right-5 top-5 z-[130] hidden lg:block">
        <LiteSwitch lite={lite} onToggle={toggleLite} />
      </div>
      <div className="hidden lg:block">
        <ToTopButton />
      </div>

      {/* Desktop-only left navigation rail. */}
      <DesktopSidebar />

      <div className="mx-auto flex min-h-screen w-full min-w-0 max-w-md flex-col px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] lg:max-w-none lg:flex-1 lg:px-10 lg:pb-14 lg:pt-9">
        {/* Mobile header card. */}
        <div className="lg:hidden">
          <Garland className="-mx-4 -mt-2 mb-1" />
          <Header />
        </div>

        {/* Desktop page heading. */}
        <div className="hidden lg:mx-auto lg:block lg:w-full lg:max-w-6xl">
          <Garland className="-mt-4 mb-2" />
        </div>
        <div
          className={`mb-6 hidden lg:mx-auto lg:w-full lg:max-w-6xl ${isPublicPage ? '' : 'lg:block'}`}
        >
          <h1 className="text-2xl font-bold text-white">{activeTab.label}</h1>
        </div>

        <div className="lg:mx-auto lg:w-full lg:max-w-6xl">
          <AuthStateBanner />
        </div>

        <main className="flex-1 pt-1 lg:mx-auto lg:w-full lg:max-w-6xl">{children}</main>

        {/* Desktop site footer (same as leanhustle.net). */}
        <div className="mt-16 hidden lg:-mx-10 lg:block">
          <MarketplacesSection />
          <SiteFooter />
        </div>
      </div>

      {/* Mobile bottom tab bar (hidden on desktop). */}
      <BottomNavigation />

      {/* Glass toasts («Добавлено в корзину»): above the tab bar, centred. */}
      <GlassToaster
        side="bottom"
        align="center"
        offset={96}
        title="Уведомления"
        labels={{ less: 'Свернуть', clear: 'Очистить' }}
        aria-label="Уведомления"
      />
    </div>
  );
}

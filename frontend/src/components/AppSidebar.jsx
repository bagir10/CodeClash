import React, { useState } from 'react';
import { LogOut, Shield, Flame, Menu, X } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'duel', emoji: '⚔️', label: '1v1 Online' },
  { id: 'practice', emoji: '🧩', label: 'Məşq' },
  { id: 'tournament', emoji: '🏟️', label: 'Turnir' },
  { id: 'lessons', emoji: '🎬', label: 'Video Dərslər' },
  { id: 'leaderboard', emoji: '📊', label: 'Liderlik' },
  { id: 'olympiad', emoji: '🏆', label: 'Olimpiada' },
];

export default function AppSidebar({
  activeTab,
  onSelectTab,
  user,
  userElo = 1200,
  streakCount = 0,
  onlineCount = 0,
  onOpenMyProfile,
  onLogout,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const initial = user?.username ? user.username.charAt(0).toUpperCase() : 'O';

  const handleNavClick = (tabId) => {
    setDrawerOpen(false);
    onSelectTab(tabId);
  };

  return (
    <>
      {/* =====================================================================
          DESKTOP FIXED SIDEBAR (240px)
      ====================================================================== */}
      <aside className="hidden md:flex flex-col fixed inset-y-0 left-0 w-[240px] bg-[#21201d] border-r border-white/[0.08] z-40 select-none">
        {/* Brand Header */}
        <div className="px-4 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNavClick('duel')}
            className="flex items-center gap-3 text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-[#81b64c] border-b-4 border-[#5d8734] flex items-center justify-center text-lg shadow-sm group-hover:bg-[#8fc458] transition-colors">
              <span role="img" aria-label="CodeClash">
                ⚔️
              </span>
            </div>
            <span className="text-lg font-extrabold tracking-tight text-white leading-none">
              Code<span className="text-[#81b64c]">Clash</span>
            </span>
          </button>
        </div>

        {/* Live Online Pill */}
        <div className="px-3.5 pt-3 pb-1">
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#181715] border border-white/[0.08] text-[11px]">
            <span className="flex items-center gap-2 text-[#bababa] font-medium">
              <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
              <span>Onlayn</span>
            </span>
            <span className="font-bold text-white font-mono">{onlineCount} Aktiv</span>
          </div>
        </div>

        {/* Single-Line Navigation Links */}
        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all relative group ${
                  isActive
                    ? 'bg-[#2a2825] text-white border border-white/[0.08] shadow-sm'
                    : 'text-[#bababa] hover:text-white hover:bg-[#2a2825]/60 border border-transparent'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#81b64c]" />
                )}
                <span className="text-base leading-none shrink-0">{item.emoji}</span>
                <span
                  className={`text-[13px] font-bold leading-none truncate ${
                    isActive ? 'text-white' : 'text-[#d4d4d4] group-hover:text-white'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Compact Bottom User Profile Card + Logout Icon */}
        <div className="p-3 border-t border-white/[0.08] bg-[#1b1a17]">
          <div className="bg-[#2a2825] border border-white/[0.08] rounded-xl p-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenMyProfile}
              title="Profil və Matç Tarixçəsi"
              className="flex-1 min-w-0 flex items-center gap-2.5 text-left group"
            >
              <div className="w-9 h-9 rounded-lg bg-[#181715] border border-white/[0.08] group-hover:border-[#81b64c]/45 flex items-center justify-center text-[#81b64c] font-extrabold text-sm shrink-0 transition-colors">
                {initial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate group-hover:text-[#8fc458] transition-colors">
                  {user?.username || 'Oyunçu'}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#81b64c]/15 border border-[#81b64c]/40 text-[#8fc458] font-mono text-[10px] font-bold">
                    <Shield className="w-2.5 h-2.5" />
                    <span>{userElo}</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#f59e0b]/15 border border-[#f59e0b]/35 text-[#f59e0b] font-mono text-[10px] font-bold">
                    <Flame className="w-2.5 h-2.5" />
                    <span>{streakCount}</span>
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onLogout}
              title="Hesabdan Çıxış"
              className="p-2 rounded-lg bg-[#181715] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa] hover:text-[#ef4444] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          MOBILE TOP HEADER & SLIDE-OVER DRAWER (<768px)
      ====================================================================== */}
      <header className="md:hidden sticky top-0 z-30 bg-[#21201d]/95 backdrop-blur border-b border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between select-none">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Menyu"
            className="p-2 rounded-lg bg-[#2a2825] border border-white/[0.08] text-[#bababa] hover:text-white"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('duel')}
            className="flex items-center gap-2"
          >
            <div className="w-8 h-8 rounded-lg bg-[#81b64c] border-b-2 border-[#5d8734] flex items-center justify-center text-sm">
              <span>⚔️</span>
            </div>
            <span className="text-base font-extrabold text-white tracking-tight">
              Code<span className="text-[#81b64c]">Clash</span>
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMyProfile}
            className="flex items-center gap-1.5 bg-[#2a2825] border border-white/[0.08] px-2.5 py-1.5 rounded-lg"
          >
            <span className="text-[10px] font-mono font-bold text-[#f59e0b]">
              🔥{streakCount}
            </span>
            <span className="text-xs font-bold text-white max-w-[70px] truncate">
              {user?.username || 'Oyunçu'}
            </span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#81b64c]/20 text-[#8fc458]">
              {userElo}
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Çıxış"
            className="p-2 rounded-lg bg-[#2a2825] border border-white/[0.08] text-[#bababa] hover:text-[#ef4444]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-64 max-w-[82vw] bg-[#21201d] border-r border-white/[0.08] h-full flex flex-col p-4 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#81b64c] border-b-2 border-[#5d8734] flex items-center justify-center text-sm">
                  ⚔️
                </div>
                <span className="text-base font-extrabold text-white">
                  Code<span className="text-[#81b64c]">Clash</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg bg-[#2a2825] border border-white/[0.08] text-[#bababa]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#181715] border border-white/[0.08] text-xs">
              <span className="flex items-center gap-2 text-[#bababa]">
                <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
                <span>Onlayn</span>
              </span>
              <span className="font-mono font-bold text-white">{onlineCount} Aktiv</span>
            </div>

            <nav className="flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left relative ${
                      isActive
                        ? 'bg-[#2a2825] text-white border border-white/[0.08]'
                        : 'text-[#bababa] hover:text-white hover:bg-[#2a2825]/60'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#81b64c]" />
                    )}
                    <span className="text-base">{item.emoji}</span>
                    <span className="text-sm font-bold">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Quick-Nav Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#21201d]/95 backdrop-blur border-t border-white/[0.08] px-1 py-1.5 flex items-center justify-around select-none">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                isActive ? 'bg-[#2a2825] text-white' : 'text-[#bababa] hover:text-white'
              }`}
            >
              <span className="text-sm leading-none">{item.emoji}</span>
              <span
                className={`text-[9px] font-bold mt-1 truncate max-w-[58px] ${
                  isActive ? 'text-[#81b64c]' : 'text-[#bababa]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

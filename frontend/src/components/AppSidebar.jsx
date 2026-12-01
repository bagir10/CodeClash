import React from 'react';
import { LogOut, Trophy, PlayCircle, BarChart3, Swords, Shield } from 'lucide-react';

const NAV_ITEMS = [
  {
    id: 'duel',
    emoji: '⚔️',
    label: '1v1 Online',
    description: 'Blitz & Klassik Duel',
    icon: Swords,
  },
  {
    id: 'tournament',
    emoji: '🏆',
    label: 'Turnir',
    description: '30 Nəfərlik Yarış',
    icon: Trophy,
  },
  {
    id: 'lessons',
    emoji: '🎬',
    label: 'Video Dərslər',
    description: 'Python & Alqoritm',
    icon: PlayCircle,
  },
  {
    id: 'leaderboard',
    emoji: '📊',
    label: 'Liderlik',
    description: 'Canlı Elo Reytinqi',
    icon: BarChart3,
  },
];

export default function AppSidebar({
  activeTab,
  onSelectTab,
  user,
  userElo = 1200,
  onlineCount = 0,
  onLogout,
}) {
  const initial = user?.username ? user.username.charAt(0).toUpperCase() : 'O';

  return (
    <>
      {/* =====================================================================
          DESKTOP FIXED SIDEBAR (240px)
      ====================================================================== */}
      <aside className="hidden md:flex flex-col fixed inset-y-0 left-0 w-[240px] bg-[#1f1e1b] border-r border-[#3d3a36] z-40 select-none">
        {/* Brand Header */}
        <div className="px-4 py-5 border-b border-[#3d3a36] flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSelectTab('duel')}
            className="flex items-center space-x-2.5 text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-[#81b64c] border-b-4 border-[#5d8734] flex items-center justify-center text-lg shadow-sm group-hover:bg-[#95c662] transition-colors">
              <span role="img" aria-label="CodeClash">
                ⚔️
              </span>
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white block leading-none">
                Code<span className="text-[#81b64c]">Clash</span>
              </span>
              <span className="text-[10px] font-semibold text-[#bababa] tracking-wide uppercase mt-1 block">
                Python Duel Arena
              </span>
            </div>
          </button>
        </div>

        {/* Live Status Pill */}
        <div className="px-4 pt-3 pb-1">
          <div className="flex items-center justify-between px-3 py-1.5 rounded-md bg-[#262421] border border-[#3d3a36] text-[11px]">
            <span className="flex items-center space-x-1.5 text-[#bababa]">
              <span className="w-2 h-2 rounded-full bg-[#81b64c] animate-pulse" />
              <span>Onlayn Arena</span>
            </span>
            <span className="font-bold text-white font-mono">{onlineCount} Aktiv</span>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center space-x-3 px-3 py-3 rounded-lg text-left transition-all relative group ${
                  isActive
                    ? 'bg-[#312e2b] text-white border border-[#3d3a36] shadow-sm'
                    : 'text-[#bababa] hover:text-white hover:bg-[#262421] border border-transparent'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#81b64c]" />
                )}
                <span className="text-lg leading-none shrink-0">{item.emoji}</span>
                <div className="min-w-0 flex-1">
                  <span
                    className={`block text-sm font-bold leading-tight truncate ${
                      isActive ? 'text-white' : 'text-[#e5e5e5] group-hover:text-white'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span className="block text-[11px] text-[#bababa] truncate mt-0.5">
                    {item.description}
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Bottom User Profile Card & Google/Supabase Logout */}
        <div className="p-3 border-t border-[#3d3a36] bg-[#1a1916] space-y-2.5">
          <div className="bg-[#262421] border border-[#3d3a36] rounded-lg p-3 flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-md bg-[#312e2b] border border-[#3d3a36] flex items-center justify-center text-[#81b64c] font-extrabold text-sm shrink-0">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-white truncate">
                  {user?.username || 'Oyunçu'}
                </span>
                <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#769656]/25 border border-[#769656]/50 text-[#95c662] font-mono text-[10px] font-bold shrink-0">
                  <Shield className="w-2.5 h-2.5" />
                  <span>{userElo}</span>
                </span>
              </div>
              {user?.email && (
                <p className="text-[10px] text-[#bababa] truncate mt-0.5 font-mono">
                  {user.email}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 rounded-lg bg-[#312e2b] hover:bg-[#3b3733] border border-[#3d3a36] text-xs font-bold text-[#bababa] hover:text-white transition-colors flex items-center justify-center space-x-2"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>Hesabdan Çıxış</span>
          </button>
        </div>
      </aside>

      {/* =====================================================================
          MOBILE TOP BAR (<768px)
      ====================================================================== */}
      <header className="md:hidden sticky top-0 z-30 bg-[#1f1e1b] border-b border-[#3d3a36] px-4 py-2.5 flex items-center justify-between select-none">
        <button
          type="button"
          onClick={() => onSelectTab('duel')}
          className="flex items-center space-x-2"
        >
          <div className="w-8 h-8 rounded-lg bg-[#81b64c] border-b-2 border-[#5d8734] flex items-center justify-center text-sm">
            <span>⚔️</span>
          </div>
          <span className="text-base font-extrabold text-white tracking-tight">
            Code<span className="text-[#81b64c]">Clash</span>
          </span>
        </button>

        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5 bg-[#262421] border border-[#3d3a36] px-2.5 py-1 rounded-md">
            <span className="text-xs font-bold text-white max-w-[90px] truncate">
              {user?.username || 'Oyunçu'}
            </span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#769656]/25 text-[#95c662]">
              {userElo}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Çıxış"
            className="p-2 rounded-md bg-[#312e2b] border border-[#3d3a36] text-[#bababa] hover:text-white"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
          </button>
        </div>
      </header>

      {/* =====================================================================
          MOBILE BOTTOM NAVIGATION (<768px)
      ====================================================================== */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1f1e1b] border-t border-[#3d3a36] px-1 py-1.5 flex items-center justify-around select-none">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 rounded-lg transition-all ${
                isActive
                  ? 'bg-[#312e2b] text-white'
                  : 'text-[#bababa] hover:text-white'
              }`}
            >
              <span className="text-base leading-none">{item.emoji}</span>
              <span
                className={`text-[10px] font-bold mt-1 truncate max-w-[72px] ${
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

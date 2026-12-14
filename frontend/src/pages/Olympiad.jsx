import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import AppSidebar from '../components/AppSidebar';
import OlympiadView from '../components/OlympiadView';
import { getStoredStreak } from '../utils/dailyChallenge';

export default function OlympiadPage({ session }) {
  const navigate = useNavigate();

  let user = null;
  if (session?.user) {
    try {
      const saved =
        sessionStorage.getItem('codeclash_user') || localStorage.getItem('codeclash_user');
      user = saved
        ? JSON.parse(saved)
        : {
            id: session.user.id,
            username:
              session.user.user_metadata?.username ||
              session.user.user_metadata?.full_name ||
              session.user.email?.split('@')[0] ||
              'Oyunçu',
          };
    } catch {
      user = { id: session.user.id, username: 'Oyunçu' };
    }
  }

  const userElo = user
    ? (() => {
        try {
          return Number(localStorage.getItem(`codeclash_elo_${user.id}`)) || 1200;
        } catch {
          return 1200;
        }
      })()
    : 1200;

  const streakCount = user ? getStoredStreak(user.id).streak : 0;

  const handleLogout = async () => {
    await supabase.auth.signOut();
    sessionStorage.removeItem('codeclash_user');
    localStorage.removeItem('codeclash_user');
    navigate('/');
  };

  if (session && user) {
    return (
      <div className="min-h-screen bg-[#181715] text-white flex flex-col md:flex-row">
        <AppSidebar
          activeTab="olympiad"
          onSelectTab={(tab) => {
            if (tab === 'olympiad') return;
            navigate(tab === 'duel' ? '/' : `/?tab=${tab}`);
          }}
          user={user}
          userElo={userElo}
          streakCount={streakCount}
          onlineCount={0}
          onOpenMyProfile={() => navigate('/')}
          onLogout={handleLogout}
        />
        <div className="flex-1 md:pl-[240px] pb-20 md:pb-8 min-w-0">
          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <OlympiadView />
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#181715] text-white">
      <header className="bg-[#21201d] border-b border-white/[0.08] px-4 sm:px-6 py-3 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#81b64c] border-b-4 border-[#5d8734] flex items-center justify-center text-lg">
            <span>⚔️</span>
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white leading-none">
            Code<span className="text-[#81b64c]">Clash</span>
          </span>
        </Link>

        <Link
          to="/"
          className="px-3.5 py-2 rounded-lg bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-xs font-bold text-[#bababa] hover:text-white transition-colors"
        >
          ← Əsas Səhifə
        </Link>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <OlympiadView />
      </main>
    </div>
  );
}

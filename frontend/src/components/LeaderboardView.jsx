import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { Trophy, RefreshCw, Shield, Award, Search, Flame, Crown } from 'lucide-react';

function getLeagueBadge(elo) {
  if (elo >= 1500) {
    return {
      label: 'Usta',
      cls: 'bg-[#81b64c]/20 text-[#8fc458] border border-[#81b64c]/45',
    };
  }
  if (elo >= 1300) {
    return {
      label: 'Peşəkar',
      cls: 'bg-[#f59e0b]/15 text-[#f59e0b] border border-[#f59e0b]/40',
    };
  }
  return {
    label: 'Həvəskar',
    cls: 'bg-[#181715] text-[#bababa] border border-white/[0.08]',
  };
}

const PODIUM_STYLES = {
  1: {
    border: 'border-[#f59e0b]/50',
    badge: 'bg-[#f59e0b] text-black',
    glow: 'from-[#f59e0b]/15 to-transparent',
    eloColor: 'text-[#f59e0b]',
  },
  2: {
    border: 'border-slate-300/35',
    badge: 'bg-slate-200 text-black',
    glow: 'from-slate-300/10 to-transparent',
    eloColor: 'text-slate-200',
  },
  3: {
    border: 'border-amber-600/45',
    badge: 'bg-amber-700 text-white',
    glow: 'from-amber-700/15 to-transparent',
    eloColor: 'text-amber-400',
  },
};

export default function LeaderboardView({
  user,
  userElo = 1200,
  onlineCount = 0,
  onSelectPlayer,
}) {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, role, total_wins')
        .order('total_wins', { ascending: false })
        .limit(50);

      let list = [];
      const currentId = user?.id;
      const currentName = user?.username || 'Oyunçu';

      if (!error && Array.isArray(data) && data.length > 0) {
        list = data.map((p) => {
          const wins = Number(p.total_wins) || 0;
          const computedElo =
            typeof p.elo_rating === 'number' ? p.elo_rating : 1200 + wins * 16;
          return {
            id: p.id,
            username: p.username || 'Oyunçu',
            wins,
            elo: p.id === currentId ? Math.max(userElo, computedElo) : computedElo,
          };
        });
      }

      if (currentId && !list.some((item) => item.id === currentId)) {
        list.push({
          id: currentId,
          username: currentName,
          wins: 0,
          elo: userElo,
        });
      }

      list.sort((a, b) => {
        if (b.elo !== a.elo) return b.elo - a.elo;
        return b.wins - a.wins;
      });

      setPlayers(list);
    } catch {
      if (user?.id) {
        setPlayers([
          {
            id: user.id,
            username: user.username || 'Oyunçu',
            wins: 0,
            elo: userElo,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  }, [user, userElo]);

  useEffect(() => {
    let mounted = true;
    if (mounted) {
      fetchLeaderboard();
    }
    return () => {
      mounted = false;
    };
  }, [fetchLeaderboard]);

  const filteredPlayers = players.filter((p) =>
    p.username.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  const myRank = players.findIndex((p) => p.id === user?.id) + 1;
  const topThree = players.slice(0, 3);

  return (
    <div className="space-y-5 select-none">
      {/* Header Banner (Clean Single-Line Heading, No Subtitle) */}
      <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-xl shrink-0">
            📊
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Canlı Elo Liderlik Cədvəli
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-[#181715] border border-white/[0.08] rounded-xl px-3.5 py-2 text-xs">
            <span className="text-[#bababa] block text-[10px] uppercase font-bold">
              Sizin Sıranız
            </span>
            <span className="font-mono font-extrabold text-[#8fc458] text-sm">
              {myRank > 0 ? `#${myRank}` : '-'} • {userElo} Elo
            </span>
          </div>

          <button
            type="button"
            onClick={fetchLeaderboard}
            disabled={loading}
            className="p-2.5 rounded-xl bg-[#2a2825] hover:bg-[#33302c] border border-white/[0.08] text-[#bababa] hover:text-white transition-colors"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#81b64c]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {topThree.map((player, index) => {
            const rank = index + 1;
            const style = PODIUM_STYLES[rank];
            const league = getLeagueBadge(player.elo);
            const isMe = player.id === user?.id;

            return (
              <button
                key={player.id}
                type="button"
                onClick={() => onSelectPlayer?.(player)}
                className={`bg-[#2a2825] hover:bg-[#33302c] border ${style.border} rounded-2xl p-5 text-left transition-all relative overflow-hidden group shadow-lg`}
              >
                <div
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${style.glow}`}
                />
                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-black shrink-0 ${style.badge}`}
                    >
                      {rank === 1 ? <Crown className="w-4 h-4" /> : `#${rank}`}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-extrabold text-white truncate block group-hover:text-[#8fc458] transition-colors">
                        {player.username} {isMe && '(Siz)'}
                      </span>
                      <span className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold ${league.cls}`}>
                        {league.label}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="relative z-10 mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between font-mono">
                  <span className={`text-lg font-black ${style.eloColor}`}>
                    {player.elo} Elo
                  </span>
                  <span className="text-xs text-[#bababa]">{player.wins} qələbə</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Stat Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#f59e0b]">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#bababa] font-semibold block">
              Reytinqdəki Oyunçular
            </span>
            <span className="text-lg font-extrabold text-white font-mono">
              {players.length}
            </span>
          </div>
        </div>

        <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#81b64c]">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#bababa] font-semibold block">
              Sizin Elo Reytinqiniz
            </span>
            <span className="text-lg font-extrabold text-[#8fc458] font-mono">
              {userElo}
            </span>
          </div>
        </div>

        <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2a2825] border border-white/[0.08] flex items-center justify-center text-[#38bdf8]">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#bababa] font-semibold block">
              Aktiv Arena Otaqları
            </span>
            <span className="text-lg font-extrabold text-white font-mono">
              {onlineCount}
            </span>
          </div>
        </div>
      </div>

      {/* Zebra-Free Rankings Table */}
      <div className="bg-[#21201d] border border-white/[0.08] rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 bg-[#1b1a17] border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#81b64c]" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Top Kodlaşdırıcılar
            </h3>
          </div>

          <div className="relative flex items-center w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#bababa] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Oyunçu axtar..."
              className="w-full bg-[#181715] border border-white/[0.08] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#8a8680] focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        {loading && players.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#bababa] font-mono">
            Liderlik cədvəli yüklənir...
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#bababa]">
            Axtarışa uyğun oyunçu tapılmadı.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            <div className="px-4 sm:px-6 py-2.5 bg-[#181715] text-[11px] font-bold uppercase tracking-wider text-[#bababa] grid grid-cols-12">
              <div className="col-span-2 sm:col-span-1">Sıra</div>
              <div className="col-span-5 sm:col-span-5">Oyunçu</div>
              <div className="col-span-3 sm:col-span-3 text-center">Liqa</div>
              <div className="col-span-2 sm:col-span-3 text-right">Elo / Qələbə</div>
            </div>

            {filteredPlayers.map((player) => {
              const globalRank = players.findIndex((p) => p.id === player.id) + 1;
              const isMe = player.id === user?.id;
              const league = getLeagueBadge(player.elo);

              return (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => onSelectPlayer?.(player)}
                  className={`w-full text-left px-4 sm:px-6 py-3.5 grid grid-cols-12 items-center transition-colors cursor-pointer ${
                    isMe
                      ? 'bg-[#81b64c]/12 border-l-4 border-l-[#81b64c] hover:bg-[#81b64c]/20'
                      : 'hover:bg-[#2a2825]'
                  }`}
                >
                  <div className="col-span-2 sm:col-span-1">
                    <span
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-mono text-xs font-extrabold ${
                        globalRank === 1
                          ? 'bg-[#f59e0b] text-black'
                          : globalRank === 2
                          ? 'bg-slate-200 text-black'
                          : globalRank === 3
                          ? 'bg-amber-700 text-white'
                          : 'bg-[#181715] text-[#bababa] border border-white/[0.08]'
                      }`}
                    >
                      {globalRank}
                    </span>
                  </div>

                  <div className="col-span-5 sm:col-span-5 flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#181715] border border-white/[0.08] flex items-center justify-center text-xs font-extrabold text-[#81b64c] shrink-0">
                      {player.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-white truncate block">
                        {player.username}{' '}
                        {isMe && (
                          <span className="ml-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#81b64c] text-white font-bold">
                            Siz
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-3 sm:col-span-3 text-center">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${league.cls}`}>
                      {league.label}
                    </span>
                  </div>

                  <div className="col-span-2 sm:col-span-3 text-right font-mono">
                    <span className="text-sm font-extrabold text-[#8fc458] block">
                      {player.elo}
                    </span>
                    <span className="text-[10px] text-[#bababa]">{player.wins} qələbə</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

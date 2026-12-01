import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { Trophy, RefreshCw, Shield, Award, Search, Flame } from 'lucide-react';

function getLeagueBadge(elo) {
  if (elo >= 1800) {
    return {
      label: 'Qrossmeyster',
      cls: 'bg-amber-950/70 text-amber-300 border border-amber-500/40',
    };
  }
  if (elo >= 1500) {
    return {
      label: 'Usta',
      cls: 'bg-[#769656]/25 text-[#95c662] border border-[#769656]/50',
    };
  }
  if (elo >= 1300) {
    return {
      label: 'Namizəd',
      cls: 'bg-[#262421] text-white border border-[#524e48]',
    };
  }
  return {
    label: 'Həvəskar',
    cls: 'bg-[#262421] text-[#bababa] border border-[#3d3a36]',
  };
}

export default function LeaderboardView({ user, userElo = 1200, onlineCount = 0 }) {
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
            typeof p.elo_rating === 'number'
              ? p.elo_rating
              : 1200 + wins * 16;
          return {
            id: p.id,
            username: p.username || 'Oyunçu',
            wins,
            elo: p.id === currentId ? Math.max(userElo, computedElo) : computedElo,
          };
        });
      }

      // Ensure current logged-in player always appears on the board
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

  return (
    <div className="space-y-6 select-none">
      {/* Header Banner */}
      <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-11 h-11 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-2xl shrink-0">
            📊
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Canlı Elo Liderlik Cədvəli
            </h2>
            <p className="text-xs sm:text-sm text-[#bababa] mt-1">
              1v1 kod duellərində qalib gəlin, Elo reytinqinizi yüksəldin və zirvəyə qalxın.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="bg-[#262421] border border-[#3d3a36] rounded-lg px-3.5 py-2 text-xs">
            <span className="text-[#bababa] block text-[10px] uppercase font-bold">
              Sizin Sıranız
            </span>
            <span className="font-mono font-extrabold text-[#81b64c] text-sm">
              {myRank > 0 ? `#${myRank}` : '-'} • {userElo} Elo
            </span>
          </div>

          <button
            type="button"
            onClick={fetchLeaderboard}
            disabled={loading}
            className="p-2.5 rounded-lg bg-[#262421] hover:bg-[#3b3733] border border-[#3d3a36] text-[#bababa] hover:text-white transition-colors"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#81b64c]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Stat Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-4 flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-amber-400">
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

        <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-4 flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-[#81b64c]">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] text-[#bababa] font-semibold block">
              Sizin Elo Reytinqiniz
            </span>
            <span className="text-lg font-extrabold text-[#81b64c] font-mono">
              {userElo}
            </span>
          </div>
        </div>

        <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl p-4 flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-[#95c662]">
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

      {/* Leaderboard Table Card */}
      <div className="bg-[#312e2b] border border-[#3d3a36] rounded-xl overflow-hidden shadow-xl">
        <div className="p-4 bg-[#1f1e1b] border-b border-[#3d3a36] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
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
              className="w-full bg-[#262421] border border-[#3d3a36] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-[#8a8680] focus:outline-none focus:border-[#81b64c]"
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
          <div className="divide-y divide-[#3d3a36]">
            <div className="px-4 sm:px-6 py-2.5 bg-[#262421] text-[11px] font-bold uppercase tracking-wider text-[#bababa] grid grid-cols-12">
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
                <div
                  key={player.id}
                  className={`px-4 sm:px-6 py-3.5 grid grid-cols-12 items-center transition-colors ${
                    isMe
                      ? 'bg-[#769656]/15 border-l-4 border-l-[#81b64c]'
                      : 'hover:bg-[#262421]/60'
                  }`}
                >
                  {/* Rank */}
                  <div className="col-span-2 sm:col-span-1">
                    <span
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-md font-mono text-xs font-extrabold ${
                        globalRank === 1
                          ? 'bg-amber-400 text-black'
                          : globalRank === 2
                          ? 'bg-gray-300 text-black'
                          : globalRank === 3
                          ? 'bg-amber-700 text-white'
                          : 'bg-[#262421] text-[#bababa] border border-[#3d3a36]'
                      }`}
                    >
                      {globalRank}
                    </span>
                  </div>

                  {/* Player Info */}
                  <div className="col-span-5 sm:col-span-5 flex items-center space-x-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-[#262421] border border-[#3d3a36] flex items-center justify-center text-xs font-extrabold text-[#81b64c] shrink-0">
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

                  {/* League */}
                  <div className="col-span-3 sm:col-span-3 text-center">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${league.cls}`}>
                      {league.label}
                    </span>
                  </div>

                  {/* Elo & Wins */}
                  <div className="col-span-2 sm:col-span-3 text-right font-mono">
                    <span className="text-sm font-extrabold text-[#95c662] block">
                      {player.elo}
                    </span>
                    <span className="text-[10px] text-[#bababa]">
                      {player.wins} qələbə
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

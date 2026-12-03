import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { getLocalMatchHistory } from '../utils/dailyChallenge';
import { X, Trophy, Shield, TrendingUp, Calendar } from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

function getLeagueInfo(elo) {
  if (elo >= 1500) {
    return {
      label: 'Usta',
      cls: 'bg-[#769656]/25 text-[#95c662] border border-[#769656]/60',
    };
  }
  if (elo >= 1300) {
    return {
      label: 'Peşəkar',
      cls: 'bg-amber-950/60 text-amber-300 border border-amber-500/40',
    };
  }
  return {
    label: 'Həvəskar',
    cls: 'bg-[#262421] text-[#bababa] border border-[#3d3a36]',
  };
}

function buildChartPoints(matches, currentElo) {
  // Ordered chronologically (oldest -> newest)
  const chronological = [...matches]
    .filter((m) => typeof m.eloAfter === 'number' && m.mode !== 'bot')
    .reverse();

  let values = chronological.map((m) => m.eloAfter);

  if (values.length < 2) {
    // Baseline curve when fewer than 2 ranked matches exist
    const base = Math.max(800, currentElo - 15);
    values = [base, Math.round((base + currentElo) / 2), currentElo];
  }

  const width = 340;
  const height = 96;
  const padX = 14;
  const padY = 14;

  const minVal = Math.min(...values) - 25;
  const maxVal = Math.max(...values) + 25;
  const range = Math.max(10, maxVal - minVal);

  const points = values.map((val, idx) => {
    const x =
      values.length === 1
        ? width / 2
        : padX + (idx / (values.length - 1)) * (width - padX * 2);
    const y = height - padY - ((val - minVal) / range) * (height - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `${points[0].x},${height} ${polyline} ${points[points.length - 1].x},${height}`;

  return { points, polyline, area, minVal: Math.min(...values), maxVal: Math.max(...values), width, height };
}

export default function PlayerProfileModal({ player, currentUser, onClose }) {
  const [loading, setLoading] = useState(true);
  const [profileData, setProfileData] = useState({
    elo: player?.elo || 1200,
    wins: player?.wins || 0,
    losses: player?.losses || 0,
    recentMatches: [],
  });

  useEffect(() => {
    if (!player?.id) return;
    let mounted = true;

    async function loadProfile() {
      setLoading(true);
      let serverProfile = null;

      try {
        const res = await fetch(`${API_URL}/api/players/${encodeURIComponent(player.id)}/profile`);
        const data = await res.json();
        if (data?.success && data.profile) {
          serverProfile = data.profile;
        }
      } catch {
        // Fallback below
      }

      // Query Supabase `matches` directly as well with graceful fallback
      let supabaseMatches = [];
      try {
        const { data: rows, error } = await supabase
          .from('matches')
          .select('*')
          .or(`player1_id.eq.${player.id},player2_id.eq.${player.id}`)
          .order('created_at', { ascending: false })
          .limit(15);

        if (!error && Array.isArray(rows) && rows.length > 0) {
          supabaseMatches = rows.map((m) => {
            const isP1 = m.player1_id === player.id;
            const won = m.winner_id === player.id;
            return {
              id: m.id,
              opponentName: (isP1 ? m.player2_name : m.player1_name) || 'Rəqib',
              result: won ? 'win' : 'loss',
              eloDelta: Number(isP1 ? m.player1_elo_delta : m.player2_elo_delta) || 0,
              eloAfter: Number(isP1 ? m.player1_elo_after : m.player2_elo_after) || player.elo || 1200,
              mode: m.mode || '1v1',
              playedAt: m.created_at || new Date().toISOString(),
            };
          });
        }
      } catch {
        // Optional matches table fallback
      }

      if (!mounted) return;

      const localMatches =
        player.id === currentUser?.id ? getLocalMatchHistory(player.id) : [];

      const mergedMap = new Map();
      for (const m of [
        ...(serverProfile?.recentMatches || []),
        ...supabaseMatches,
        ...localMatches,
      ]) {
        if (m && m.id && !mergedMap.has(m.id)) {
          mergedMap.set(m.id, m);
        }
      }

      const recentMatches = Array.from(mergedMap.values())
        .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
        .slice(0, 15);

      const calcWins = recentMatches.filter((m) => m.result === 'win').length;
      const calcLosses = recentMatches.filter((m) => m.result === 'loss').length;

      setProfileData({
        elo: Math.max(player.elo || 1200, serverProfile?.elo || 1200),
        wins: Math.max(player.wins || 0, serverProfile?.wins || 0, calcWins),
        losses: Math.max(player.losses || 0, serverProfile?.losses || 0, calcLosses),
        recentMatches,
      });
      setLoading(false);
    }

    loadProfile();
    return () => {
      mounted = false;
    };
  }, [player, currentUser?.id]);

  if (!player) return null;

  const totalGames = profileData.wins + profileData.losses;
  const winRate = totalGames > 0 ? Math.round((profileData.wins / totalGames) * 100) : 0;
  const league = getLeagueInfo(profileData.elo);
  const chart = buildChartPoints(profileData.recentMatches, profileData.elo);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#312e2b] border border-[#3d3a36] rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Profile Header */}
        <div className="bg-[#1f1e1b] border-b border-[#3d3a36] px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#312e2b] border border-[#81b64c]/60 flex items-center justify-center text-xl font-extrabold text-[#81b64c] shrink-0">
              {(player.username || 'O').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold text-white truncate">
                  {player.username || 'Oyunçu'}
                </h3>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${league.cls}`}>
                  {league.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-mono text-[#95c662] font-bold mt-0.5">
                <Shield className="w-3.5 h-3.5" />
                <span>{profileData.elo} Elo</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-[#262421] hover:bg-[#3d3a36] border border-[#3d3a36] text-[#bababa] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Win / Loss / Win Rate Cards */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[#262421] border border-[#3d3a36] rounded-xl p-3 text-center">
              <span className="text-[10px] font-bold uppercase text-[#bababa] block">
                Qələbə
              </span>
              <span className="text-lg font-extrabold font-mono text-[#81b64c]">
                {profileData.wins}
              </span>
            </div>
            <div className="bg-[#262421] border border-[#3d3a36] rounded-xl p-3 text-center">
              <span className="text-[10px] font-bold uppercase text-[#bababa] block">
                Məğlubiyyət
              </span>
              <span className="text-lg font-extrabold font-mono text-rose-400">
                {profileData.losses}
              </span>
            </div>
            <div className="bg-[#262421] border border-[#3d3a36] rounded-xl p-3 text-center">
              <span className="text-[10px] font-bold uppercase text-[#bababa] block">
                Qələbə Faizi
              </span>
              <span className="text-lg font-extrabold font-mono text-white">
                {winRate}%
              </span>
            </div>
          </div>

          {/* Lightweight SVG Elo Change Chart */}
          <div className="bg-[#262421] border border-[#3d3a36] rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-white">
                <TrendingUp className="w-4 h-4 text-[#81b64c]" />
                <span>Elo Dəyişimi Qrafiki</span>
              </span>
              <span className="font-mono text-[11px] text-[#bababa]">
                {chart.minVal} – {chart.maxVal}
              </span>
            </div>

            <div className="w-full overflow-hidden">
              <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="w-full h-24">
                <defs>
                  <linearGradient id="eloAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#81b64c" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#81b64c" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <polygon points={chart.area} fill="url(#eloAreaGrad)" />
                <polyline
                  fill="none"
                  stroke="#81b64c"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chart.polyline}
                />
                {chart.points.map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r="3.5"
                    fill="#95c662"
                    stroke="#262421"
                    strokeWidth="1.5"
                  />
                ))}
              </svg>
            </div>
          </div>

          {/* Recent Matches List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-white">
              <span className="flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>Son Matçlar</span>
              </span>
              <span className="font-mono text-[11px] text-[#bababa]">
                {profileData.recentMatches.length} oyun
              </span>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs font-mono text-[#bababa]">
                Matç tarixçəsi yüklənir...
              </div>
            ) : profileData.recentMatches.length === 0 ? (
              <div className="bg-[#262421] border border-[#3d3a36] rounded-xl p-6 text-center text-xs text-[#bababa]">
                Hələ qeydə alınmış matç tarixçəsi yoxdur.
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {profileData.recentMatches.map((m, idx) => {
                  const isWin = m.result === 'win';
                  const deltaStr =
                    m.mode === 'bot'
                      ? 'Unranked'
                      : m.eloDelta >= 0
                      ? `+${m.eloDelta}`
                      : `${m.eloDelta}`;

                  return (
                    <div
                      key={m.id || idx}
                      className="bg-[#262421] border border-[#3d3a36] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white truncate block">
                          vs {m.opponentName || 'Rəqib'}
                        </span>
                        <span className="text-[10px] font-mono text-[#8a8680] flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3" />
                          <span>
                            {new Date(m.playedAt || Date.now()).toLocaleDateString()}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            isWin
                              ? 'bg-[#769656]/25 text-[#95c662] border border-[#769656]/50'
                              : 'bg-rose-950/70 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {isWin ? 'Qələbə' : 'Məğlubiyyət'}
                        </span>
                        <span
                          className={`font-extrabold w-14 text-right ${
                            m.mode === 'bot'
                              ? 'text-[#bababa] text-[10px]'
                              : m.eloDelta >= 0
                              ? 'text-[#81b64c]'
                              : 'text-rose-400'
                          }`}
                        >
                          {deltaStr}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

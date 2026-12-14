import React, { useState } from 'react';
import { Trophy, UserCheck, Shield } from 'lucide-react';
import OlympiadStudentPanel from './OlympiadStudentPanel';
import OlympiadTeacherPanel from './OlympiadTeacherPanel';

export default function OlympiadView() {
  const [activeSubTab, setActiveSubTab] = useState('student'); // 'student' | 'admin'

  return (
    <div className="space-y-6">
      {/* Top Section Header (Clean Single-Line Heading, No Subtitle, Only 2 Tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#81b64c] border-b-4 border-[#5d8734] flex items-center justify-center text-white shadow">
            <Trophy className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Olimpiada</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-[#181715] border border-white/[0.08] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSubTab('student')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSubTab === 'student'
                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                : 'text-[#bababa] hover:text-white hover:bg-[#21201d]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Şagird Girişi</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('admin')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSubTab === 'admin'
                ? 'bg-[#81b64c] text-white border-b-2 border-[#5d8734]'
                : 'text-[#bababa] hover:text-white hover:bg-[#21201d]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Müəllim Paneli</span>
          </button>
        </div>
      </div>

      {activeSubTab === 'student' ? <OlympiadStudentPanel /> : <OlympiadTeacherPanel />}
    </div>
  );
}

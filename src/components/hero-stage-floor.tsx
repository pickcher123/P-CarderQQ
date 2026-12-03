'use client';

export function HeroStageFloor() {
  return (
    <div className="absolute inset-x-0 bottom-0 top-1/3 pointer-events-none select-none overflow-hidden z-[2]">
      {/* 1. 中心立體舞台垂直光束與向上投射漫射（純徑向漸層，零 GPU blur 開銷） */}
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[90vw] max-w-[1160px] h-[380px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at 50% 85%, rgba(245,158,11,0.16) 0%, rgba(245,158,11,0.05) 45%, transparent 72%)' }}
      />
      <div
        className="absolute bottom-8 left-1/2 -translate-x-1/2 w-[60vw] max-w-[740px] h-[240px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at 50% 80%, rgba(6,182,212,0.11) 0%, rgba(6,182,212,0.03) 45%, transparent 72%)' }}
      />

      {/* 2. 底部微光過渡與雷射分界地平線 (Laser Horizon Sheen) */}
      <div className="absolute bottom-0 inset-x-0 h-24 bg-gradient-to-t from-background via-background/60 to-transparent" />
      
      {/* 4. 鋒芒光條與核心光點飾標 (Razor Edge Light Line) */}
      <div className="absolute bottom-0 inset-x-0 flex items-center justify-center">
        <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-amber-400/50 to-transparent opacity-80" />
        <div className="absolute w-28 h-[2px] bg-gradient-to-r from-amber-300 via-white to-amber-300 shadow-[0_0_12px_#fbbf24]" />
        <div className="absolute w-2 h-2 rotate-45 bg-amber-300 shadow-[0_0_10px_#fbbf24] border border-slate-950" />
      </div>
    </div>
  );
}

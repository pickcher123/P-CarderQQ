import { motion, useReducedMotion } from 'framer-motion';
import { CardItem } from '@/components/card-item';
import { RandomPlayerCard } from '@/components/random-player-card';
import { Button } from '@/components/ui/button';
import { FastForward, Disc3 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { type PeelCorner, PEEL_CORNER_LABELS, getCornerPeelGeometry } from '@/lib/corner-peel';

export function RevealComponent({
    currentPrize,
    step,
    isChanging,
    isSqueezing,
    revealPercent,
    peelCorner = 'tr',
    rarityVisuals,
    pointPrizeRarityStyles,
    handleSqueezeStart,
    handleSqueezeMove,
    handleSqueezeEnd,
    completeReveal,
    squeezeRef
}: {
    currentPrize: any,
    step: string,
    isChanging: boolean,
    isSqueezing: boolean,
    revealPercent: number,
    peelCorner?: PeelCorner,
    rarityVisuals: any,
    pointPrizeRarityStyles: any,
    handleSqueezeStart: any,
    handleSqueezeMove: any,
    handleSqueezeEnd: any,
    completeReveal: any,
    squeezeRef: any
}) {
    const shouldReduceMotion = useReducedMotion();
    const visual = currentPrize ? (rarityVisuals[currentPrize.rarity] || rarityVisuals.common) : rarityVisuals.common;
    const isLegendaryRevealed = (step === 'revealing' || revealPercent === 100) && currentPrize && (currentPrize.rarity === 'legendary' || currentPrize.type === 'last-prize');
    const peelGeo = getCornerPeelGeometry(peelCorner, revealPercent);

    return (
        <motion.div 
            initial={shouldReduceMotion ? { opacity: 0 } : { y: -160, opacity: 0, scale: 0.9, rotate: -6 }}
            animate={shouldReduceMotion ? { opacity: 1 } : isLegendaryRevealed ? { 
                y: [0, -10, 2, 0], 
                scale: [1, 1.06, 0.99, 1], 
                rotate: [0, -1.5, 1.5, 0], 
                opacity: 1 
            } : { y: 0, opacity: 1, scale: 1, rotate: 0 }}
            transition={shouldReduceMotion ? {
                duration: 0.2,
                ease: [0.23, 1, 0.32, 1],
            } : isLegendaryRevealed ? {
                duration: 0.45,
                ease: [0.23, 1, 0.32, 1],
            } : { 
                type: 'spring', 
                duration: 0.45,
                bounce: 0.16,
            }}
            className="flex flex-col items-center w-full max-w-[min(205px,58vw,34dvh)] sm:max-w-[min(225px,35dvh)] md:max-w-[min(245px,35dvh)] relative transform-gpu will-change-transform"
        >
            {/* 傳奇震撼身後向外擴散黃金衝擊波（純 transform + opacity 合成，移除昂貴 70px 動態陰影重繪） */}
            {isLegendaryRevealed && !shouldReduceMotion && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[-1]">
                    <motion.div
                        initial={{ scale: 0.95, opacity: 0.85 }}
                        animate={{ scale: [0.95, 1.75], opacity: [0.85, 0] }}
                        transition={{ duration: 1.2, ease: "easeOut", repeat: Infinity, repeatDelay: 0.45 }}
                        className="absolute w-full h-full rounded-[2.2rem] border-2 border-amber-300/85 will-change-transform transform-gpu"
                    />
                    <motion.div
                        initial={{ scale: 0.95, opacity: 0.7 }}
                        animate={{ scale: [0.95, 2.05], opacity: [0.7, 0] }}
                        transition={{ duration: 1.45, ease: "easeOut", delay: 0.25, repeat: Infinity, repeatDelay: 0.45 }}
                        className="absolute w-full h-full rounded-[2.5rem] border border-yellow-200/70 will-change-transform transform-gpu"
                    />
                </div>
            )}

            <div className={cn(
                "relative p-1 bg-slate-900 border-[4px] md:border-[5px] rounded-[2.2rem] shadow-2xl overflow-hidden w-full transition-[border-color,transform] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)]",
                isLegendaryRevealed
                    ? "border-amber-400 shadow-[0_0_85px_rgba(245,158,11,1),0_0_160px_rgba(251,191,36,0.75),inset_0_0_30px_rgba(254,240,138,0.85)] ring-4 ring-amber-300/90 scale-[1.03]"
                    : (step === 'revealing' && revealPercent === 100 && visual.glow),
                !isLegendaryRevealed && "border-slate-950"
            )}>
                <div 
                    ref={squeezeRef} 
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                    className={cn(
                        "relative bg-transparent rounded-[1.1rem] border-[5px] border-slate-950 overflow-hidden aspect-[2.5/4] flex items-center justify-center touch-none select-none transition-transform duration-150 [&_img]:[-webkit-user-drag:none] [&_img]:select-none",
                        revealPercent >= 100 || step === 'revealing'
                            ? "cursor-pointer"
                            : "cursor-grab active:cursor-grabbing"
                    )}
                    style={{ transform: isSqueezing && revealPercent > 0 ? peelGeo.tiltTransform : 'none' }}
                    onPointerDown={revealPercent >= 100 || step === 'revealing' ? undefined : handleSqueezeStart} 
                    onPointerMove={revealPercent >= 100 || step === 'revealing' ? undefined : handleSqueezeMove} 
                    onPointerUp={revealPercent >= 100 || step === 'revealing' ? undefined : handleSqueezeEnd} 
                    onPointerCancel={revealPercent >= 100 || step === 'revealing' ? undefined : handleSqueezeEnd}
                >
                    <div
                        draggable={false}
                        onDragStart={(e) => e.preventDefault()}
                        className={cn(
                            "relative w-full h-full z-10 flex items-center justify-center p-1.5 select-none transition-opacity duration-200",
                            revealPercent >= 100 || step === 'revealing' ? "pointer-events-auto" : "pointer-events-none",
                            isChanging || (revealPercent === 0 && step !== 'revealing') ? "opacity-0" : "opacity-100"
                        )}
                    >
                        {currentPrize && (
                            <>
                                {currentPrize.ticketNumber && (
                                    <div className="absolute top-2.5 left-2.5 z-40 px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shadow-lg border border-yellow-200 flex items-center gap-1 leading-tight">
                                        <span>🎯 籤號 #{currentPrize.ticketNumber}</span>
                                    </div>
                                )}
                                {(currentPrize.type === 'card' || currentPrize.type === 'last-prize') && !currentPrize.name?.includes('隨機球員') && !currentPrize.isPoints ? (
                                    <div className="relative w-full h-full rounded-xl overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.5)]">
                                        <CardItem 
                                            key={currentPrize.id || currentPrize.name}
                                            name={currentPrize.name} 
                                            imageUrl={currentPrize.imageUrl} 
                                            backImageUrl={currentPrize.backImageUrl} 
                                            imageHint={currentPrize.name} 
                                            rarity={currentPrize.rarity} 
                                            serialNumber={currentPrize.serialNumber} 
                                            isFlippable={true} 
                                            priority 
                                            className="w-full h-full aspect-[2.5/4]"
                                        />
                                    </div>
                                ) : (
                                    <div className="relative w-full h-full rounded-xl overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.5)]">
                                        <RandomPlayerCard 
                                            rarity={currentPrize.rarity} 
                                            points={currentPrize.points} 
                                            title={currentPrize.name} 
                                            showBuybackHint={false}
                                            className="w-full h-full aspect-[2.5/4] !rounded-xl"
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    
                    <div 
                        className={cn(
                            "absolute inset-0 z-30 bg-[#0a0f1c] rounded-[1.1rem] sm:rounded-[1.3rem] border-2 sm:border-[3px] border-amber-300/45 flex flex-col items-center justify-center pointer-events-none select-none shadow-[inset_0_0_24px_rgba(251,191,36,0.16)]",
                            isSqueezing || isChanging
                                ? "transition-none"
                                : "transition-[clip-path,opacity] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]",
                            revealPercent >= 100 ? "opacity-0 invisible" : "opacity-100"
                        )} 
                        style={{ clipPath: peelGeo.coverClipPath }} 
                    >
                        {revealPercent === 0 && (
                            <>
                                <div className="absolute top-1.5 left-1.5 w-6 h-6 border-t-2 border-l-2 border-amber-300/80 rounded-tl-lg flex items-start justify-start p-0.5">
                                    <div className="w-2.5 h-2.5 bg-gradient-to-br from-amber-300/60 to-transparent rounded-tl-sm" />
                                </div>
                                <div className="absolute top-1.5 right-1.5 w-6 h-6 border-t-2 border-r-2 border-amber-300/80 rounded-tr-lg flex items-start justify-end p-0.5">
                                    <div className="w-2.5 h-2.5 bg-gradient-to-bl from-amber-300/60 to-transparent rounded-tr-sm" />
                                </div>
                                <div className="absolute bottom-1.5 left-1.5 w-6 h-6 border-b-2 border-l-2 border-amber-300/80 rounded-bl-lg flex items-end justify-start p-0.5">
                                    <div className="w-2.5 h-2.5 bg-gradient-to-tr from-amber-300/60 to-transparent rounded-bl-sm" />
                                </div>
                                <div className="absolute bottom-1.5 right-1.5 w-6 h-6 border-b-2 border-r-2 border-amber-300/80 rounded-br-lg flex items-end justify-end p-0.5">
                                    <div className="w-2.5 h-2.5 bg-gradient-to-tl from-amber-300/60 to-transparent rounded-br-sm" />
                                </div>
                            </>
                        )}
                        <div className="relative">
                            <div className="absolute inset-0 bg-amber-400/20 blur-xl" />
                            <Disc3 className="w-10 h-10 sm:w-12 sm:h-12 text-[#FDE68A] animate-spin-slow mb-2 sm:mb-3 relative z-10" />
                        </div>
                        <span className="font-headline text-xs sm:text-sm font-black text-[#FDE68A] tracking-[0.25em] italic drop-shadow-md">P+ CARDER</span>
                        <p className="text-[10px] text-slate-300 mt-2 sm:mt-3 font-bold tracking-wider text-center px-3">
                            {isSqueezing && revealPercent > 0
                                ? `正從${PEEL_CORNER_LABELS[peelCorner]}掀開...`
                                : '全方向滑動掀開咪牌'}
                        </p>
                    </div>

                    {revealPercent > 0 && revealPercent < 100 && (
                        <div
                            className={cn(
                                "absolute inset-0 z-40 pointer-events-none select-none",
                                isSqueezing
                                    ? "transition-none"
                                    : "transition-[clip-path,opacity] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            )}
                            style={{
                                clipPath: peelGeo.flapClipPath,
                                background: peelGeo.flapGradient,
                            }}
                        />
                    )}
                </div>
            </div>
            {step === 'ready-to-reveal' && (
                <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={completeReveal}
                    className="mt-4 h-8 px-6 rounded-full bg-white/10 border border-white/20 text-[10px] font-black text-primary uppercase tracking-[0.2em] hover:bg-primary/20 transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] shadow-xl"
                >
                    <FastForward className="w-3 h-3 mr-1.5" /> 快速開獎 SKIP
                </Button>
            )}
        </motion.div>
    );
}

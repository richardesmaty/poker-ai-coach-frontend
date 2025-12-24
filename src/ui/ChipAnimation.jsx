import { useEffect, useState } from "react";

const SEAT_POSITIONS = [
  "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
  "bottom-[8%] right-[8%]",
  "top-1/2 right-0 -translate-y-1/2 translate-x-1/2",
  "top-[8%] right-[8%]",
  "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2",
  "top-[8%] left-[8%]",
  "top-1/2 left-0 -translate-y-1/2 -translate-x-1/2",
  "bottom-[8%] left-[8%]",
];

export function ChipAnimation({ fromSeat, amount, arrangedPlayers, playSound }) {
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    // Play chip sound when animation starts
    if (playSound) {
      playSound();
    }
    
    const timer = setTimeout(() => setIsAnimating(false), 1000);
    return () => clearTimeout(timer);
  }, [playSound]);

  // Find the seat index for this player
  const playerData = arrangedPlayers.find(ap => ap.player.seat === fromSeat);
  if (!playerData) return null;

  const posClass = SEAT_POSITIONS[playerData.seatIdx] || "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2";

  return (
    <div
      className={`absolute ${posClass} pointer-events-none z-20 transition-all duration-1000 ${
        isAnimating ? "opacity-100" : "opacity-0"
      }`}
      style={{
        transform: isAnimating 
          ? "translate(-50%, -50%)" 
          : "translate(-50%, -50%) translateY(-200px) scale(0.5)"
      }}
    >
      <div className="bg-amber-500 text-zinc-900 font-bold text-xs px-3 py-1 rounded-full shadow-lg border-2 border-amber-300">
        ${amount}
      </div>
    </div>
  );
}
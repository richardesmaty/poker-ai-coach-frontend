// frontend/src/ui/Cards.jsx
// Cards component with animations

const SUIT_SYMBOLS = {
  s: "♠",
  h: "♥",
  d: "♦",
  c: "♣",
};

export function Card({ card, size = "normal", delay = 0 }) {
  if (!card || card.length < 2) return null;

  const rank = card.slice(0, -1);
  const suitChar = card.slice(-1);
  const suit = SUIT_SYMBOLS[suitChar] || suitChar;
  const isRed = suitChar === "h" || suitChar === "d";

  const sizeClasses = {
    small: "w-12 h-16 text-sm",
    normal: "w-16 h-22 text-xl",
    large: "w-20 h-28 text-2xl",
  };

  const sizeClass = sizeClasses[size] || sizeClasses.normal;

  return (
    <div
      className={`
        ${sizeClass}
        bg-white rounded-lg shadow-lg
        flex flex-col items-center justify-center
        font-bold border-2
        ${isRed ? "text-red-500 border-red-100" : "text-gray-900 border-gray-200"}
        transform transition-all duration-300
        hover:scale-105 hover:shadow-xl
        animate-card-deal
      `}
      style={{
        animationDelay: `${delay}ms`,
      }}
    >
      <div className="leading-none">
        {rank}
        {suit}
      </div>
    </div>
  );
}

export function CardsRow({ cards, size = "normal" }) {
  if (!cards || cards.length === 0) return null;

  return (
    <div className="flex gap-2 items-center justify-center">
      {cards.map((card, idx) => (
        <Card key={`${card}-${idx}`} card={card} size={size} delay={idx * 100} />
      ))}
    </div>
  );
}

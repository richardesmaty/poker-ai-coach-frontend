// src/ui/Cards.jsx
/* Simple card + row layout helpers */

export function Card({ children, className = "" }) {
  return (
    <div
      className={`rounded-2xl bg-slate-900/80 border border-slate-700/70 shadow-lg p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export function CardsRow({ children, className = "" }) {
  return (
    <div className={`flex gap-2 justify-center items-center flex-wrap ${className}`}>
      {children}
    </div>
  );
}

// src/ui/Button.jsx
/* Simple reusable button for the app */

export function Button({ children, variant = "primary", className = "", ...props }) {
  const base =
    "inline-flex items-center justify-center px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

  const variants = {
    primary: "bg-emerald-500 hover:bg-emerald-600 text-white",
    secondary: "bg-slate-700 hover:bg-slate-600 text-white",
    ghost: "bg-transparent hover:bg-slate-800 text-slate-100 border border-slate-700",
  };

  const classes = `${base} ${variants[variant] || variants.primary} ${className}`;

  return (
    <button className={classes} {...props}>
      {children}
    </button>
  );
}

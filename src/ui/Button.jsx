// frontend/src/ui/Button.jsx
// Button component for the poker game

export function Button({ 
  children, 
  onClick, 
  disabled = false, 
  variant = "primary",
  className = "",
  ...props 
}) {
  const baseClasses = "px-4 py-2 rounded-lg font-semibold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-zinc-900";
  
  const variantClasses = {
    primary: "bg-indigo-600 hover:bg-indigo-700 text-white focus:ring-indigo-500",
    secondary: "bg-zinc-700 hover:bg-zinc-600 text-zinc-100 focus:ring-zinc-500",
    danger: "bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-500",
  };

  const selectedVariant = variantClasses[variant] || variantClasses.primary;

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${baseClasses} ${selectedVariant} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

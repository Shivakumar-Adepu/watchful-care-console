import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';

export type ThemeMode = 'clinical' | 'cyber' | 'warm';

const themes: { id: ThemeMode; color: string; label: string }[] = [
  { id: 'clinical', color: 'bg-blue-500', label: 'Clinical' },
  { id: 'cyber', color: 'bg-violet-500', label: 'Cyber' },
  { id: 'warm', color: 'bg-amber-500', label: 'Warm' },
];

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('vv-theme') as ThemeMode) || 'clinical';
    }
    return 'clinical';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('vv-theme', theme);
  }, [theme]);

  const cycleTheme = () => {
    const idx = themes.findIndex(t => t.id === theme);
    const next = themes[(idx + 1) % themes.length];
    setTheme(next.id);
  };

  const current = themes.find(t => t.id === theme)!;

  return (
    <button
      onClick={cycleTheme}
      className={cn(
        'relative w-8 h-8 rounded-full border-2 border-border shadow-md transition-all duration-300',
        'hover:scale-110 hover:shadow-lg active:scale-95',
        'flex items-center justify-center',
        current.color,
      )}
      title={`Theme: ${current.label} — Click to switch`}
    >
      <div className="absolute inset-1 rounded-full bg-background/30 backdrop-blur-sm" />
      <span className="relative text-[8px] font-bold text-white drop-shadow-sm tracking-wider">
        {current.label.slice(0, 1)}
      </span>
    </button>
  );
}

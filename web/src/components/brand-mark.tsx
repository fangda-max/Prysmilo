import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-lg border border-cyan-300/25 bg-slate-950 shadow-[0_0_34px_rgba(34,211,238,0.18)]",
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="size-7" role="img">
        <defs>
          <linearGradient id="prysmilo-mark-a" x1="7" y1="5" x2="25" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7dd3fc" />
            <stop offset="0.52" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
          <linearGradient id="prysmilo-mark-b" x1="8" y1="23" x2="24" y2="7" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ecfeff" />
            <stop offset="1" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        <path
          d="M16 4.8 27.2 11v10L16 27.2 4.8 21V11L16 4.8Z"
          fill="url(#prysmilo-mark-a)"
          fillOpacity="0.28"
          stroke="url(#prysmilo-mark-a)"
          strokeWidth="1.6"
        />
        <path d="M9.5 12.7 16 9l6.5 3.7v7.1L16 23.2l-6.5-3.4v-7.1Z" fill="#020617" fillOpacity="0.82" />
        <path d="M10.2 12.9 16 16.1l5.8-3.2M16 16.1v6.3M10.2 19.4 16 16.1" stroke="url(#prysmilo-mark-b)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

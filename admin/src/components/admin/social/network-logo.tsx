import type { Network } from "@/lib/builder/social/shared";
import { cn } from "@/lib/utils";
// Network logos: in colour when connected, pale grey when not.
export function NetworkLogo({ network, on = true, className }: { network: Network; on?: boolean; className?: string }) {
  const style = cn("size-9 shrink-0 transition-[filter,opacity]", !on && "opacity-35 grayscale", className);
  if (network === "instagram")
    return (
      <svg viewBox="0 0 40 40" className={style} aria-hidden="true">
        <defs>
          <radialGradient id="ig-logo" cx="0.3" cy="1.05" r="1.15">
            <stop offset="0" stopColor="#ffd776" />
            <stop offset="0.3" stopColor="#f7772e" />
            <stop offset="0.58" stopColor="#dd2a7b" />
            <stop offset="0.85" stopColor="#8134af" />
            <stop offset="1" stopColor="#515bd4" />
          </radialGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill="url(#ig-logo)" />
        <g fill="none" stroke="#fff" strokeWidth="2.6">
          <rect x="9" y="9" width="22" height="22" rx="6.5" />
          <circle cx="20" cy="20" r="5.3" />
        </g>
        <circle cx="26.4" cy="13.6" r="1.6" fill="#fff" />
      </svg>
    );
  if (network === "facebook")
    return (
      <svg viewBox="0 0 24 24" className={style} aria-hidden="true">
        <circle cx="12" cy="12" r="11.6" fill="#fff" />
        <path
          fill="#0866ff"
          d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
        />
      </svg>
    );
  const note =
    "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z";
  return (
    <svg viewBox="0 0 40 40" className={style} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#000" />
      <g transform="translate(9 8.6)">
        <path d={note} fill="#25f4ee" transform="translate(-0.9 -0.7)" />
        <path d={note} fill="#fe2c55" transform="translate(0.9 0.7)" />
        <path d={note} fill="#fff" />
      </g>
    </svg>
  );
}

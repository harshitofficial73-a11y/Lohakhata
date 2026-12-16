/** Lohakhata mark: a navy tile with a steel bar and the letters L and K. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" role="img">
      <rect x="0" y="0" width="48" height="48" rx="10" fill="#1F4E9A" />
      <rect x="8" y="30" width="32" height="4" rx="2" fill="#C9D3E0" />
      <rect x="8" y="36" width="32" height="2" rx="1" fill="#8A94A6" />
      <text x="24" y="25" textAnchor="middle" fontFamily="system-ui, Arial, sans-serif" fontSize="18" fontWeight="700" fill="#FFFFFF">
        LK
      </text>
    </svg>
  );
}

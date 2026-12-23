const STARS = [
  [5, 6], [12, 15], [19, 4], [24, 11], [31, 7], [37, 18], [43, 3], [50, 9], [57, 15], [62, 5],
  [68, 20], [73, 8], [88, 17], [92, 5], [9, 24], [28, 22], [47, 21], [16, 9], [54, 24], [83, 24],
] as const;

export function LoginScene() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 96 64"
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      className="fixed inset-0 h-full w-full"
    >
      <defs>
        <linearGradient id="night-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1026" />
          <stop offset="0.6" stopColor="#232c5c" />
          <stop offset="1" stopColor="#4a4574" />
        </linearGradient>
        <radialGradient id="lantern">
          <stop offset="0" stopColor="#ffc65c" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffc65c" stopOpacity="0" />
        </radialGradient>
        <pattern id="night-grass" width="8" height="16" patternUnits="userSpaceOnUse" y="52">
          <rect width="8" height="16" fill="#3a2c25" />
          <rect width="8" height="2" fill="#35542f" />
          <path d="M0 2h1v1H0zM3 2h2v1H3zM6 2h1v1H6z" fill="#2c4728" />
          <path d="M2 5h1v1H2zM5 8h1v1H5zM1 10h1v1H1z" fill="#2e221c" />
        </pattern>
      </defs>
      <rect width="96" height="64" fill="url(#night-sky)" />
      {STARS.map(([x, y], i) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="0.4"
          height="0.4"
          fill="#fff"
          className={i % 3 ? "opacity-70" : "motion-safe:animate-pulse"}
          style={{ animationDelay: `${i * 0.35}s` }}
        />
      ))}
      <path d="M76 8h7v7h-7z" fill="#f3efd8" />
      <path d="M77 10h2v1h-2zM80 12h2v2h-2z" fill="#d6d0b3" />
      <path d="M0 42h8v-4h10v-5h8v6h12v3h16v-4h9v-6h11v5h8v3h14v14H0z" fill="#1c2646" />
      <path d="M0 47h14v-3h12v4h22v-3h14v3h16v-4h18v12H0z" fill="#1d3230" />
      <path d="M12 43h3v9h-3zM82 41h3v11h-3z" fill="#2f2419" />
      <path d="M7 33h13v10H7zM9 30h9v3H9zM77 31h13v10H77zM79 28h9v3h-9z" fill="#1f3a22" />
      <path d="M8 35h2v2H8zM15 32h2v2h-2zM17 39h2v2h-2zM79 34h2v2h-2zM85 30h2v2h-2z" fill="#2a4d2c" />
      <rect y="52" width="96" height="16" fill="url(#night-grass)" />
      <circle cx="26.5" cy="45.5" r="11" fill="url(#lantern)" />
      <circle cx="70.5" cy="45.5" r="11" fill="url(#lantern)" />
      <path d="M26 47h1v5h-1zM70 47h1v5h-1z" fill="#3b2c1b" />
      <path d="M25 44h3v3h-3zM69 44h3v3h-3z" fill="#2a2a2c" />
      <path d="M25.5 44.5h2v2h-2zM69.5 44.5h2v2h-2z" fill="#ffd873" />
    </svg>
  );
}

export function MailboxIcon() {
  return (
    <svg aria-hidden viewBox="0 0 22 16" shapeRendering="crispEdges" className="h-20">
      <path d="M2 4h16v11H2zM4 2h12v2H4z" fill="#bc3028" />
      <path d="M4 4h12v10H4z" fill="#d8443a" />
      <path d="M2 14h16v2H2z" fill="#40434a" />
      <path d="M7 7h6v1.5H7z" fill="#40434a" />
      <path d="M18 6h2V3h2v2h-1v3h-3z" fill="#f3c550" />
    </svg>
  );
}

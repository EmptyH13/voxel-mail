// Lightweight picture for devices without WebGL or with reduced motion.
export function FlatScene(props: { doorOpen: boolean; hasMail: boolean; panelOpen: boolean }) {
  const { doorOpen, hasMail, panelOpen } = props;
  return (
    <svg
      aria-hidden
      viewBox="0 0 96 64"
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      className={`absolute inset-y-0 h-full overflow-visible ${panelOpen ? "left-0 w-full lg:-left-[40%] lg:w-[140%]" : "left-0 w-full translate-y-[13%]"}`}
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f86d8" />
          <stop offset="1" stopColor="#b9d9ee" />
        </linearGradient>
        <pattern id="grass" width="8" height="16" patternUnits="userSpaceOnUse" y="48">
          <rect width="8" height="16" fill="#866043" />
          <rect width="8" height="3" fill="#6b9a40" />
          <path d="M0 3h1v1H0zM3 3h2v1H3zM6 3h1v1H6z" fill="#5c8636" />
          <path d="M2 6h1v1H2zM5 8h1v1H5zM1 10h1v1H1z" fill="#6f4e36" />
        </pattern>
      </defs>
      <rect width="96" height="64" fill="url(#sky)" />
      <rect x="74" y="7" width="7" height="7" fill="#fff2c4" />
      <path d="M8 12h14v3H8zM12 10h7v2h-7zM52 17h12v2H52zM55 15h6v2h-6z" fill="#fff" opacity=".85" />
      <path d="M0 40h10v-4h12v-3h9v5h11v4h14v-6h13v-4h12v5h15v11H0z" fill="#5d8a3c" opacity=".55" />
      <g>
        <path d="M13 38h3v10h-3zM80 36h3v12h-3z" fill="#70542f" />
        <path d="M8 28h13v8H8zM10 25h9v3h-9zM75 26h13v8H75zM77 23h9v3h-9z" fill="#48762c" />
        <path d="M9 30h2v2H9zM15 27h2v2h-2zM18 32h2v2h-2zM77 29h2v2h-2zM83 25h2v2h-2z" fill="#5e9239" />
      </g>
      <rect y="48" width="96" height="16" fill="url(#grass)" />
      <g>
        <rect x="46" y="38" width="4" height="10" fill="#70542f" />
        <rect x="46" y="38" width="1" height="10" fill="#8a6a3e" />
        <path d="M40 28h16v10H40zM42 26h12v2H42z" fill="#bc3028" />
        <path d="M40 37h16v1H40z" fill="#40434a" />
        {doorOpen ? (
          <>
            <path d="M42 29h12v8H42zM43 27h10v2H43z" fill="#241a18" />
            {hasMail && <path d="M43 34h9v1h-9zM44 32h9v1h-9z" fill="#f0e8d2" />}
            <path d="M41 38h14v3H41z" fill="#d8443a" />
          </>
        ) : (
          <>
            <path d="M42 29h12v8H42zM43 27h10v2H43z" fill="#d8443a" />
            <path d="M46 31h4v1h-4z" fill="#40434a" />
          </>
        )}
        {hasMail ? (
          <path d="M57 24h1v9h-1zM58 24h4v3h-4z" fill="#ffd45c" />
        ) : (
          <path d="M57 32h6v1h-6zM61 33h2v3h-2z" fill="#ffd45c" />
        )}
      </g>
    </svg>
  );
}

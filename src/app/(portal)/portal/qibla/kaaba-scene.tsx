/** Original illustrated Kaaba scene (no photo): night sky, crescent, minarets, Kaaba with gold band. */
export function KaabaScene() {
  const stars = [[30,40],[80,22],[140,60],[200,30],[260,52],[310,25],[350,70],[60,95],[230,90],[300,110],[170,105],[110,130]];
  return (
    <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" role="img" aria-label="Kaaba">
      <defs>
        <linearGradient id="ks-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1437" />
          <stop offset="0.55" stopColor="#1e3a8a" />
          <stop offset="1" stopColor="#f59e0b" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="ks-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="1" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="ks-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b45309" />
          <stop offset="0.5" stopColor="#fde047" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id="ks-glow" cx="0.5" cy="0.62" r="0.5">
          <stop offset="0" stopColor="#fde68a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="500" fill="url(#ks-sky)" />
      {stars.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1.3 : 2} fill="#fff" opacity="0.85" />)}
      <path d="M320 70 a28 28 0 1 0 22 46 a22 22 0 1 1 -22 -46 Z" fill="#fde68a" />
      <rect width="400" height="500" fill="url(#ks-glow)" />
      {/* Minarets and arcade silhouettes */}
      {[[18,150],[62,175],[330,170],[372,145]].map(([x, top], i) => (
        <g key={i} fill="#0f172a" opacity="0.85">
          <rect x={x} y={top} width="14" height={360 - top} />
          <rect x={x - 3} y={top + 30} width="20" height="6" />
          <path d={`M${x} ${top} L${x + 7} ${top - 26} L${x + 14} ${top} Z`} />
          <circle cx={x + 7} cy={top - 30} r="3" fill="#fde68a" />
        </g>
      ))}
      <path d="M0 360 L0 300 Q20 280 40 300 Q60 280 80 300 Q100 280 120 300 L120 360 Z M280 360 L280 300 Q300 280 320 300 Q340 280 360 300 Q380 280 400 300 L400 360 Z" fill="#1e293b" opacity="0.9" />
      {/* Courtyard */}
      <path d="M0 360 L400 360 L400 500 L0 500 Z" fill="url(#ks-floor)" />
      <ellipse cx="200" cy="430" rx="170" ry="40" fill="#e2e8f0" />
      {/* Kaaba (two visible faces) */}
      <path d="M130 250 L215 232 L215 400 L130 410 Z" fill="#0a0a0a" />
      <path d="M215 232 L285 248 L285 402 L215 400 Z" fill="#1c1917" />
      <path d="M130 250 L215 232 L285 248 L200 266 Z" fill="#292524" />
      <path d="M130 282 L215 264 L215 280 L130 298 Z" fill="url(#ks-gold)" />
      <path d="M215 264 L285 280 L285 296 L215 280 Z" fill="url(#ks-gold)" />
      <path d="M140 292 L150 290 M160 288 L170 286 M180 284 L190 282 M200 280 L208 278" stroke="#713f12" strokeWidth="2" />
      <path d="M238 340 L262 345 L262 398 L238 399 Z" fill="url(#ks-gold)" opacity="0.9" />
      <path d="M150 405 L165 404" stroke="#fde047" strokeWidth="3" />
      {/* Worshippers circling (simple dots) */}
      {Array.from({ length: 28 }).map((_, i) => {
        const a = (i / 28) * Math.PI * 2;
        return <circle key={i} cx={200 + Math.cos(a) * 150} cy={430 + Math.sin(a) * 34} r="3.2" fill={i % 2 ? "#f8fafc" : "#94a3b8"} stroke="#64748b" strokeWidth="0.6" />;
      })}
    </svg>
  );
}

import type { ReactNode } from 'react';
import { cx } from '@/utils/cx';

// Theme colours, so the pictures follow light, dark and custom themes.
const SOFT = 'var(--color-bg-secondary)';
const CARD = 'var(--color-bg-primary)';
const LINE = 'var(--color-border-primary)';
const FAINT = 'var(--color-border-secondary)';
const INK = 'var(--color-fg-quaternary)';
const BRAND = 'var(--color-fg-brand-secondary)';
const BRAND_SOFT = 'var(--color-bg-brand-primary)';

const card = { fill: CARD, stroke: LINE, strokeWidth: 1.5, strokeLinejoin: 'round' } as const;
const accent = { fill: BRAND_SOFT, stroke: BRAND, strokeWidth: 1.5, strokeLinejoin: 'round' } as const;
const stroke = (color = LINE, width = 1.5) => ({ fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;
const bar = (x: number, y: number, w: number, color = FAINT) => <rect x={x} y={y} width={w} height={4} rx={2} fill={color} />;
const dot = (cx: number, cy: number, r = 3, color = BRAND) => <circle cx={cx} cy={cy} r={r} fill={color} />;

/**
 * Each picture on a 120×96 canvas, over a soft circle. One per page of the app, so no two
 * pages show the same one (see where EmptyArt is used).
 */
const ART = {
  shield: (
    <>
      <path d="M60 20 84 29v18c0 16-10 27-24 33-14-6-24-17-24-33V29z" {...card} />
      <path d="m50 50 7 7 14-15" {...stroke(BRAND, 3)} />
    </>
  ),
  userPlus: (
    <>
      <circle cx={54} cy={40} r={12} {...card} />
      <path d="M32 78a22 22 0 0 1 44 0z" {...card} />
      <circle cx={82} cy={58} r={11} {...accent} />
      <path d="M82 53v10M77 58h10" {...stroke(BRAND, 2)} />
    </>
  ),
  bell: (
    <>
      <path d="M60 22a18 18 0 0 0-18 18v14l-6 10h48l-6-10V40a18 18 0 0 0-18-18z" {...card} />
      <path d="M53 70a7 7 0 0 0 14 0" {...stroke()} />
      {dot(76, 28, 6)}
    </>
  ),
  inbox: (
    <>
      <path d="M30 52 40 28h40l10 24v22a6 6 0 0 1-6 6H36a6 6 0 0 1-6-6z" {...card} />
      <path d="M30 52h18l4 8h16l4-8h18" {...stroke()} />
      {bar(48, 36, 24, BRAND)}
      {bar(46, 44, 28)}
    </>
  ),
  chat: (
    <>
      <path d="M26 30a8 8 0 0 1 8-8h36a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H44l-10 9v-9a8 8 0 0 1-8-8z" {...card} />
      {bar(36, 34, 30)}
      {bar(36, 44, 20)}
      <path d="M58 52a7 7 0 0 1 7-7h22a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7v8l-9-8H65a7 7 0 0 1-7-7z" {...accent} />
      {bar(65, 56, 20, BRAND)}
    </>
  ),
  plane: (
    <>
      <path d="M92 24 28 50l22 8 6 20 10-14 16 10z" {...card} />
      <path d="M92 24 50 58M56 78l2-16" {...stroke()} />
      <path d="M26 72c6-2 10-6 12-11" {...stroke(BRAND, 2)} strokeDasharray="3 4" />
    </>
  ),
  phone: (
    <>
      <rect x={42} y={16} width={36} height={66} rx={8} {...card} />
      <rect x={48} y={26} width={24} height={40} rx={3} fill={SOFT} />
      <rect x={52} y={32} width={16} height={10} rx={2} fill={BRAND} />
      {bar(52, 48, 16)}
      {bar(52, 56, 10)}
      <path d="M56 74h8" {...stroke(LINE, 2)} />
    </>
  ),
  apps: (
    <>
      {[0, 1].flatMap((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={36 + c * 26} y={24 + r * 26} width={22} height={22} rx={6} {...(r === 0 && c === 1 ? accent : card)} />))}
      <path d="M73 30v10M68 35h10" {...stroke(BRAND, 2)} />
    </>
  ),
  ticket: (
    <>
      <path d="M26 34h68v10a6 6 0 0 0 0 12v10H26V56a6 6 0 0 0 0-12z" {...card} />
      <path d="M72 34v32" {...stroke(FAINT)} strokeDasharray="3 3" />
      {bar(34, 44, 28, BRAND)}
      {bar(34, 52, 20)}
    </>
  ),
  building: (
    <>
      <path d="M36 80V30l22-10v60M58 80V40l26 8v32" {...card} />
      {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={42 + c * 8} y={34 + r * 12} width={4} height={6} rx={1} fill={FAINT} />))}
      <rect x={66} y={52} width={10} height={8} rx={1.5} fill={BRAND} />
      <path d="M30 80h60" {...stroke()} />
    </>
  ),
  key: (
    <>
      <circle cx={46} cy={50} r={16} {...card} />
      <circle cx={46} cy={50} r={6} fill={SOFT} stroke={LINE} strokeWidth={1.5} />
      <path d="M62 50h28M80 50v10M88 50v7" {...stroke(BRAND, 3)} />
    </>
  ),
  idCard: (
    <>
      <rect x={24} y={28} width={72} height={46} rx={7} {...card} />
      <circle cx={44} cy={48} r={8} {...accent} />
      <path d="M32 66a12 12 0 0 1 24 0" {...stroke(BRAND)} />
      {bar(62, 42, 26)}
      {bar(62, 52, 18)}
      {bar(62, 60, 22)}
    </>
  ),
  flow: (
    <>
      <rect x={24} y={28} width={24} height={16} rx={5} {...card} />
      <rect x={72} y={28} width={24} height={16} rx={5} {...card} />
      <rect x={48} y={60} width={24} height={16} rx={5} {...accent} />
      <path d="M48 36h24M36 44v8a8 8 0 0 0 8 8h4M84 44v8a8 8 0 0 1-8 8h-4" {...stroke()} />
    </>
  ),
  signature: (
    <>
      <rect x={30} y={18} width={52} height={64} rx={7} {...card} />
      {bar(38, 28, 30)}
      {bar(38, 36, 36)}
      {bar(38, 44, 24)}
      <path d="M38 68c4-8 8-8 9-2s5 4 8-2 6-2 8 2" {...stroke(BRAND, 2)} />
      <path d="m86 36 6 6-20 20h-6v-6z" {...card} />
    </>
  ),
  scale: (
    <>
      <path d="M60 22v52M46 80h28M36 34h48" {...stroke(LINE, 2)} />
      <path d="M28 54 36 34l8 20a8 8 0 0 1-16 0z" {...card} />
      <path d="M76 54l8-20 8 20a8 8 0 0 1-16 0z" {...accent} />
      {dot(60, 22, 4, INK)}
    </>
  ),
  star: (
    <>
      <path d="m60 20 10 21 23 3-17 16 4 23-20-11-20 11 4-23-17-16 23-3z" {...card} />
      <path d="m60 34 5 11 12 2-9 8 2 12-10-6" {...stroke(BRAND, 2)} />
    </>
  ),
  card: (
    <>
      <rect x={34} y={22} width={60} height={38} rx={7} fill={SOFT} stroke={FAINT} strokeWidth={1.5} />
      <rect x={26} y={36} width={60} height={38} rx={7} {...card} />
      <path d="M26 46h60" {...stroke(LINE, 5)} />
      <rect x={34} y={58} width={14} height={8} rx={2} fill={BRAND} />
      {bar(54, 60, 22)}
    </>
  ),
  tag: (
    <>
      <path d="M30 30h28l32 32-24 24-32-32z" {...card} />
      <circle cx={42} cy={42} r={5} {...accent} />
      <path d="M58 56l12 12M52 62l8 8" {...stroke(FAINT, 2)} />
    </>
  ),
  megaphone: (
    <>
      <path d="M34 44h12l30-16v44L46 56H34a6 6 0 0 1-6-6z" {...card} />
      <path d="m42 56 6 18h8l-4-18" {...card} />
      <path d="M84 40c4 4 4 16 0 20M90 34c8 8 8 24 0 32" {...stroke(BRAND, 2)} />
    </>
  ),
  briefcase: (
    <>
      <rect x={26} y={36} width={68} height={44} rx={7} {...card} />
      <path d="M48 36v-6a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v6M26 54h68" {...stroke()} />
      <rect x={54} y={50} width={12} height={9} rx={2} fill={BRAND} />
    </>
  ),
  pie: (
    <>
      <circle cx={56} cy={52} r={26} {...card} />
      <path d="M56 52V26a26 26 0 0 1 24 16z" {...accent} />
      <path d="M62 46V20a26 26 0 0 1 24 16z" fill="none" stroke={BRAND} strokeWidth={1.5} strokeDasharray="3 3" />
    </>
  ),
  bars: (
    <>
      <rect x={26} y={22} width={68} height={58} rx={8} {...card} />
      <rect x={38} y={52} width={9} height={18} rx={2} fill={FAINT} />
      <rect x={52} y={42} width={9} height={28} rx={2} fill={FAINT} />
      <rect x={66} y={34} width={9} height={36} rx={2} fill={BRAND} />
      <path d="M36 70h48" {...stroke()} />
    </>
  ),
  line: (
    <>
      <rect x={24} y={22} width={72} height={56} rx={8} {...card} />
      <path d="M34 64l14-14 10 8 18-20 10 6" {...stroke(BRAND, 2.5)} />
      <path d="M34 70h52" {...stroke(FAINT)} />
      {dot(76, 38)}
    </>
  ),
  trash: (
    <>
      <path d="M38 34h44l-4 46a6 6 0 0 1-6 5H48a6 6 0 0 1-6-5z" {...card} />
      <path d="M32 34h56M52 34v-6a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v6" {...stroke()} />
      <path d="M52 46v26M68 46v26" {...stroke(FAINT, 3)} />
      {dot(90, 24)}
    </>
  ),
  ruler: (
    <>
      <rect x={34} y={18} width={46} height={62} rx={6} {...card} />
      <rect x={40} y={26} width={34} height={10} rx={2} fill={FAINT} />
      <rect x={40} y={42} width={34} height={20} rx={2} fill="none" stroke={BRAND} strokeWidth={1.5} strokeDasharray="4 3" />
      <rect x={22} y={70} width={60} height={12} rx={2} {...card} transform="rotate(-12 52 76)" />
      <path d="M32 78l-1-4M40 77l-1-6M48 75l-1-4M56 73l-1-6M64 72l-1-4" {...stroke(INK)} />
    </>
  ),
  puzzle: (
    <>
      <path d="M30 34h16a6 6 0 1 1 12 0h16v16a6 6 0 1 0 0 12v16H30z" {...card} />
      <path d="M78 34h12v40H78V62a6 6 0 1 1 0-12z" {...accent} />
    </>
  ),
  listPlus: (
    <>
      <rect x={26} y={22} width={58} height={56} rx={8} {...card} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={34} y={32 + i * 13} width={6} height={6} rx={1.5} fill={FAINT} />
          {bar(44, 33 + i * 13, 30 - i * 6)}
        </g>
      ))}
      <circle cx={84} cy={70} r={11} {...accent} />
      <path d="M84 65v10M79 70h10" {...stroke(BRAND, 2)} />
    </>
  ),
  bookmark: (
    <>
      <rect x={30} y={24} width={52} height={56} rx={7} {...card} />
      {bar(38, 52, 30)}
      {bar(38, 62, 22)}
      <path d="M66 18h16v28l-8-6-8 6z" {...accent} />
    </>
  ),
  cubes: (
    <>
      <path d="M40 50 54 43l14 7v16l-14 7-14-7z" {...card} />
      <path d="M40 50l14 7 14-7M54 57v16" {...stroke()} />
      <path d="M62 34 76 27l14 7v16l-14 7-14-7z" {...accent} />
      <path d="M62 34l14 7 14-7M76 41v16" {...stroke(BRAND)} />
      <path d="M26 66 36 61l10 5v11l-10 5-10-5z" {...card} />
    </>
  ),
  page: (
    <>
      <rect x={26} y={20} width={68} height={60} rx={8} {...card} />
      <rect x={34} y={28} width={52} height={12} rx={3} fill={FAINT} />
      <rect x={34} y={46} width={24} height={26} rx={3} fill="none" stroke={BRAND} strokeWidth={1.5} strokeDasharray="4 3" />
      <rect x={62} y={46} width={24} height={11} rx={3} fill={FAINT} />
      <rect x={62} y={61} width={24} height={11} rx={3} fill={FAINT} />
    </>
  ),
  browser: (
    <>
      <rect x={22} y={24} width={76} height={54} rx={7} {...card} />
      <path d="M22 36h76" {...stroke()} />
      {dot(30, 30, 2, INK)}
      {dot(37, 30, 2, INK)}
      {dot(44, 30, 2, BRAND)}
      <rect x={32} y={44} width={56} height={10} rx={2} fill={BRAND_SOFT} />
      {bar(32, 60, 40)}
      {bar(32, 68, 28)}
    </>
  ),
  sidebar: (
    <>
      <rect x={22} y={24} width={76} height={54} rx={7} {...card} />
      <path d="M44 24v54" {...stroke()} />
      {bar(28, 34, 10, BRAND)}
      {bar(28, 42, 10)}
      {bar(28, 50, 10)}
      <rect x={52} y={34} width={38} height={36} rx={3} fill="none" stroke={FAINT} strokeWidth={1.5} strokeDasharray="4 3" />
    </>
  ),
  lock: (
    <>
      <path d="M46 44v-8a14 14 0 0 1 28 0v8" {...stroke(LINE, 2)} />
      <rect x={36} y={44} width={48} height={36} rx={7} {...card} />
      <circle cx={60} cy={58} r={4} fill={BRAND} />
      <path d="M60 62v8" {...stroke(BRAND, 3)} />
    </>
  ),
  link: (
    <>
      <rect x={24} y={42} width={40} height={18} rx={9} {...card} transform="rotate(-25 44 51)" />
      <rect x={56} y={38} width={40} height={18} rx={9} {...accent} transform="rotate(-25 76 47)" />
      <path d="M52 56l16-8" {...stroke(LINE, 2.5)} />
    </>
  ),
  globe: (
    <>
      <circle cx={60} cy={50} r={26} {...card} />
      <path d="M34 50h52M60 24c-10 12-10 40 0 52M60 24c10 12 10 40 0 52" {...stroke()} />
      <rect x={70} y={60} width={24} height={16} rx={4} {...accent} />
      <path d="M76 68h12" {...stroke(BRAND, 2)} />
    </>
  ),
  sparkles: (
    <>
      <path d="m38 76 34-34 6 6-34 34z" {...card} />
      <path d="M72 42l6 6" {...stroke(BRAND, 3)} />
      <path d="M82 22v10M77 27h10M92 44v8M88 48h8M62 22v6M59 25h6" {...stroke(BRAND, 2)} />
    </>
  ),
  rows: (
    <>
      <rect x={22} y={26} width={76} height={50} rx={7} {...card} />
      <path d="M22 38h76M22 50h76M22 62h76" {...stroke(FAINT)} />
      <path d="M48 26v50" {...stroke(FAINT)} />
      <rect x={52} y={42} width={30} height={4} rx={2} fill={BRAND} />
    </>
  ),
  calendar: (
    <>
      <rect x={28} y={24} width={64} height={56} rx={8} {...card} />
      <path d="M28 40h64" {...stroke()} />
      <path d="M44 18v12M76 18v12" {...stroke(INK, 2.5)} />
      {[0, 1, 2, 3].flatMap((c) => [0, 1].map((r) => <rect key={`${c}${r}`} x={36 + c * 13} y={48 + r * 13} width={8} height={8} rx={2} fill={c === 2 && r === 0 ? BRAND : FAINT} />))}
    </>
  ),
  table: (
    <>
      <rect x={22} y={24} width={76} height={54} rx={7} {...card} />
      <rect x={22} y={24} width={76} height={12} rx={7} fill={SOFT} />
      {[0, 1, 2].map((r) => (
        <g key={r}>
          {bar(30, 44 + r * 10, 14)}
          {bar(50, 44 + r * 10, 20, r === 1 ? BRAND : FAINT)}
          {bar(76, 44 + r * 10, 14)}
        </g>
      ))}
    </>
  ),
  search: (
    <>
      <rect x={26} y={22} width={56} height={60} rx={8} {...card} />
      {bar(36, 34, 30)}
      {bar(36, 44, 36)}
      {bar(36, 54, 24)}
      <circle cx={76} cy={60} r={14} {...accent} strokeWidth={2.5} />
      <path d="m86 70 10 10" {...stroke(BRAND, 3)} />
    </>
  ),
  matrix: (
    <>
      <rect x={26} y={22} width={68} height={58} rx={8} {...card} />
      {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={36 + c * 18} y={32 + r * 15} width={12} height={9} rx={2} fill={r === c ? BRAND : FAINT} opacity={r === c ? 1 : 0.9} />))}
    </>
  ),
  clock: (
    <>
      <circle cx={60} cy={50} r={26} {...card} />
      <path d="M60 34v16l10 8" {...stroke(BRAND, 3)} />
      <path d="M32 30a32 32 0 0 1 8-8" {...stroke(INK, 2)} />
      <path d="m30 22 1 9 9-1" {...stroke(INK, 2)} />
    </>
  ),
  printer: (
    <>
      <rect x={40} y={20} width={40} height={20} rx={3} {...card} />
      <rect x={26} y={38} width={68} height={28} rx={7} {...card} />
      <rect x={40} y={56} width={40} height={26} rx={3} {...card} />
      {bar(46, 64, 28, BRAND)}
      {bar(46, 72, 20)}
      {dot(84, 46, 2.5)}
    </>
  ),
  receipt: (
    <>
      <path d="M36 18h48v64l-6-4-6 4-6-4-6 4-6-4-6 4-6-4-6 4z" {...card} />
      {bar(44, 30, 18)}
      {bar(66, 30, 10)}
      {bar(44, 40, 22)}
      {bar(70, 40, 6)}
      <path d="M44 54h32" {...stroke(FAINT)} />
      {bar(44, 60, 14, BRAND)}
      {bar(64, 60, 12, BRAND)}
    </>
  ),
  shapes: (
    <>
      <rect x={28} y={42} width={30} height={30} rx={6} {...card} />
      <circle cx={76} cy={40} r={16} {...accent} />
      <path d="m76 60 16 22H60z" {...card} />
    </>
  ),
  folder: (
    <>
      <path d="M24 32a6 6 0 0 1 6-6h18l6 8h36a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6z" {...card} />
      <path d="M24 46h72" {...stroke()} />
      <rect x={40} y={20} width={36} height={22} rx={3} {...accent} transform="rotate(-6 58 31)" />
    </>
  ),
  flag: (
    <>
      <path d="M38 82V20" {...stroke(LINE, 2.5)} />
      <path d="M38 22h44l-8 13 8 13H38z" {...card} />
      <path d="M38 22h22v26H38z" fill={BRAND} opacity={0.85} />
    </>
  ),
  user: (
    <>
      <circle cx={60} cy={40} r={14} {...accent} />
      <path d="M34 80a26 26 0 0 1 52 0z" {...card} />
      {bar(50, 66, 20, BRAND)}
    </>
  ),
  map: (
    <>
      <path d="M26 30l22-8 24 8 22-8v48l-22 8-24-8-22 8z" {...card} />
      <path d="M48 22v48M72 30v48" {...stroke(FAINT)} />
      <path d="M36 58c8-10 16 6 24-4s14-12 22-4" {...stroke(BRAND, 2)} strokeDasharray="3 4" />
      {dot(82, 50, 3.5)}
    </>
  ),
  starred: (
    <>
      <rect x={28} y={28} width={50} height={50} rx={8} {...card} />
      {bar(36, 56, 26)}
      {bar(36, 64, 18)}
      <rect x={36} y={38} width={14} height={10} rx={2} fill={FAINT} />
      <path d="m82 20 6 12 13 2-10 9 3 13-12-6-12 6 3-13-10-9 13-2z" {...accent} />
    </>
  ),
  recent: (
    <>
      <rect x={42} y={18} width={46} height={34} rx={6} fill={SOFT} stroke={FAINT} strokeWidth={1.5} />
      <rect x={36} y={28} width={46} height={34} rx={6} fill={SOFT} stroke={FAINT} strokeWidth={1.5} />
      <rect x={30} y={38} width={46} height={34} rx={6} {...card} />
      {bar(38, 48, 22, BRAND)}
      {bar(38, 56, 30)}
      <path d="M94 64a14 14 0 1 1-6-12" {...stroke(BRAND, 2.5)} />
      <path d="m90 46-2 7 7 1" {...stroke(BRAND, 2.5)} />
    </>
  ),
  shared: (
    <>
      <circle cx={30} cy={40} r={8} {...card} />
      <path d="M18 66a12 12 0 0 1 24 0z" {...card} />
      <circle cx={90} cy={40} r={8} {...accent} />
      <path d="M78 66a12 12 0 0 1 24 0z" {...accent} />
      <rect x={48} y={30} width={24} height={30} rx={4} {...card} />
      {bar(52, 38, 16, BRAND)}
      {bar(52, 46, 12)}
      <path d="M44 72h32m-6-5 6 5-6 5" {...stroke(BRAND, 2)} />
    </>
  ),
  pencil: (
    <>
      <rect x={26} y={22} width={52} height={58} rx={8} {...card} />
      {bar(34, 32, 30)}
      {bar(34, 42, 36)}
      {bar(34, 52, 20, BRAND)}
      <path d="m84 30 8 8-30 30-10 2 2-10z" {...accent} />
      <path d="m78 36 8 8" {...stroke(BRAND)} />
    </>
  ),
  box: (
    <>
      <path d="M34 44 60 32l26 12v28L60 84 34 72z" {...card} />
      <path d="M34 44 60 56l26-12M60 56v28" {...stroke()} />
      <path d="M34 44 24 34l26-12 10 10M86 44l10-10-26-12-10 10" {...card} />
      {dot(88, 22)}
    </>
  ),
} satisfies Record<string, ReactNode>;

/** Which picture an empty state shows. */
export type EmptyArtKind = keyof typeof ART;

/**
 * A small picture for an empty state, drawn in the theme's colours. md (the default) for a
 * page or panel that is empty; sm inside a list, dialog or small card.
 */
export function EmptyArt({ kind = 'box', size = 'md', className }: { kind?: EmptyArtKind; size?: 'sm' | 'md'; className?: string }) {
  return (
    <svg viewBox="0 0 120 96" aria-hidden="true" className={cx('mx-auto block shrink-0', size === 'md' ? 'h-36 w-45' : 'h-24 w-30', className)}>
      <circle cx={60} cy={52} r={42} fill={SOFT} />
      {ART[kind]}
    </svg>
  );
}

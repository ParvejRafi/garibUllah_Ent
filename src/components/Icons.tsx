// Small line icons (no extra library). All use the current text colour.
type P = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const HomeIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M3 11.5 12 4l9 7.5" />
    <path d="M5.5 10v9.5h13V10" />
    <path d="M10 19.5v-5h4v5" />
  </svg>
);
export const CartIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M3 4h2.5l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h7.6a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2" />
    <circle cx="9.5" cy="19.5" r="1.3" />
    <circle cx="17" cy="19.5" r="1.3" />
  </svg>
);
export const BookIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v16H6.5A1.5 1.5 0 0 0 5 20.5z" />
    <path d="M5 4.5v16" />
    <path d="M9 8h6M9 12h6" />
  </svg>
);
export const BoxIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
  </svg>
);
export const ChartIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
  </svg>
);
export const GearIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 14.5a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
  </svg>
);
export const DownloadIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
  </svg>
);
export const CoinIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M14.5 9.2c-.4-.8-1.4-1.2-2.5-1.2-1.4 0-2.5.7-2.5 1.8 0 2.5 5 1.2 5 3.7 0 1.1-1.1 1.8-2.5 1.8-1.2 0-2.2-.5-2.6-1.4M12 6v2M12 16v2" />
  </svg>
);
export const ListIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <rect x="5" y="3.5" width="14" height="17" rx="2" />
    <path d="M9 8.5h6M9 12.5h6M9 16.5h3" />
  </svg>
);
export const ChevronIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);
// Taka sign drawn as text so it matches the app font.
const Taka = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <text x={x} y={y} textAnchor="middle" fontSize={size} fontWeight={700} fill="currentColor" stroke="none">
    ৳
  </text>
);

// Home "quick actions": one clear picture each.
// Sale: shopping bag with a taka sign (goods go out, money comes in).
export const SellIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M5 8h14l-1.2 12.5H6.2z" />
    <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
    <Taka x={12} y={18.3} size={8.5} />
  </svg>
);
// Buying stock: delivery truck bringing goods to the shop.
export const TruckIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M2.5 5.5h10.5v10H2.5z" />
    <path d="M13 9h4l3.5 3.8v2.7H13" />
    <circle cx="6.5" cy="17.5" r="1.9" fill="currentColor" />
    <circle cx="16.5" cy="17.5" r="1.9" fill="currentColor" />
  </svg>
);
// Products: a taped parcel box.
export const ParcelIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M3 4h18v4H3z" />
    <path d="M4.5 8v12h15V8" />
    <path d="M10 12h4" />
  </svg>
);
// Baki book: a notebook with a taka sign on the cover.
export const LedgerIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v18H6.5A1.5 1.5 0 0 1 5 19.5z" />
    <path d="M8 3v18" />
    <Taka x={13.5} y={15.5} size={9} />
  </svg>
);

// Dealer: a person with the box of goods they bring.
export const DealerIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <circle cx="8.5" cy="7" r="3" />
    <path d="M2.5 20v-1a5.5 5.5 0 0 1 9-4.2" />
    <path d="M13.5 12.5h7.5V20h-7.5z" />
    <path d="M13.5 15.3h7.5" />
    <path d="M17.25 12.5v2.8" />
  </svg>
);

export const ShopIcon =({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M4 9.5 5.5 4h13L20 9.5" />
    <path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" />
    <path d="M5.5 12.5V20h13v-7.5" />
    <path d="M10 20v-4.5h4V20" />
  </svg>
);
export const CalcIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
    <path d="M8 6.5h8v3H8z" />
    <path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01" strokeWidth={2.6} />
  </svg>
);
export const PrintIcon = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M7 8V3.5h10V8" />
    <rect x="3.5" y="8" width="17" height="8.5" rx="2" />
    <path d="M7 14h10v6.5H7z" />
  </svg>
);

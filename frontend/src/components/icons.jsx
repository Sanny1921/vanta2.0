// Line icons in the same stroke style as the room header controls.
// All of them inherit the current text colour and are sized in px so they line up with the
// existing header icons (17px, 2px stroke, round caps and joins).

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
  style: { display: 'block', flexShrink: 0 }
};

export function IconBell({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function IconBellOff({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      <path d="M18.63 13A17.89 17.89 0 0 1 18 8" />
      <path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14" />
      <path d="M18 8a6 6 0 0 0-9.33-5" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

export function IconX({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export function IconMore({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <circle cx="12" cy="5" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="12" cy="19" r="1.4" />
    </svg>
  );
}

export function IconCheck({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} strokeWidth={2.6}>
      <polyline points="4 12.5 9 17.5 20 6.5" />
    </svg>
  );
}

export function IconChecks({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 24" {...base} strokeWidth={2.6}>
      <polyline points="1 12.5 5.5 17 14 6.5" />
      <polyline points="9.5 13.5 12.5 17 24 4" />
    </svg>
  );
}

export function IconHeadphones({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} strokeWidth={2.2}>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 14h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="M20 14h-2a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1z" />
    </svg>
  );
}

export function IconMicOff({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base} strokeWidth={2.2}>
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <path d="M15 9.34V5a3 3 0 0 0-5.94-.6" />
      <path d="M19 10v2a7 7 0 0 1-.11 1.23" />
      <path d="M5 10v2a7 7 0 0 0 12 4.9" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );
}

export function IconVideo({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <path d="M15.5 8.5 21 5.5v13l-5.5-3" />
      <rect x="3" y="6" width="12.5" height="12" rx="2.5" />
    </svg>
  );
}

export function IconVideoOff({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <path d="M15.5 10.5V8.5a2.5 2.5 0 0 0-2.5-2.5H7" />
      <path d="M3.5 7.2A2.5 2.5 0 0 0 3 8.5v7A2.5 2.5 0 0 0 5.5 18h7a2.5 2.5 0 0 0 2.4-1.8" />
      <path d="M21 8.5v9l-5.5-3.2" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

export function IconMic({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <rect x="9" y="2" width="6" height="11" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="8.5" y1="21" x2="15.5" y2="21" />
    </svg>
  );
}

export function IconPhoneOff({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <path d="M3 10.5c5-3.5 13-3.5 18 0l-1.6 3.1-4.4-1.2v-2.2a9.6 9.6 0 0 0-6 0v2.2L4.6 13.6z" />
    </svg>
  );
}

export function IconSignal({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <line x1="5" y1="20" x2="5" y2="16" />
      <line x1="10" y1="20" x2="10" y2="12" />
      <line x1="15" y1="20" x2="15" y2="8" />
      <line x1="20" y1="20" x2="20" y2="4" />
    </svg>
  );
}

export function IconClock({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...base}>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 16 14" />
    </svg>
  );
}

// Small stroke icons for the Megh Sabha agents (24×24, currentColor).
const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

/** A map pin, for the farmer's chosen place. */
export const PinIcon = () => (
  <svg {...base} width={14} height={14}>
    <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
);

export const SatelliteIcon = () => (
  <svg {...base}>
    <rect x="9" y="9" width="6" height="6" rx="1" transform="rotate(45 12 12)" />
    <path d="M7.8 7.8 4.6 4.6M5.5 9.5 2.8 6.8 6.8 2.8 9.5 5.5M16.2 16.2l3.2 3.2M18.5 14.5l2.7 2.7-4 4-2.7-2.7" />
  </svg>
);

export const PhysicsIcon = () => (
  <svg {...base}>
    <path d="M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.6 1.5A3.3 3.3 0 0 1 16.5 15H7Z" />
    <path d="M8 18.5h8M10 21h4" />
  </svg>
);

export const CrowdIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="8" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
    <circle cx="17" cy="9" r="2.3" />
    <path d="M15.8 14.2A4.5 4.5 0 0 1 21 19" />
  </svg>
);

export const FolkIcon = () => (
  <svg {...base}>
    <path d="M6 4h10a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2V4Z" />
    <path d="M6 4a2 2 0 0 0-2 2v1h2M9.5 9h5M9.5 12.5h5" />
  </svg>
);

export const RefereeIcon = () => (
  <svg {...base}>
    <path d="M12 3v17M7 20h10M5 7h14M5 7l-2.5 6a3 3 0 0 0 5 0L5 7ZM19 7l-2.5 6a3 3 0 0 0 5 0L19 7Z" />
  </svg>
);

export const AGENT_ICONS = { Satellite: SatelliteIcon, Physics: PhysicsIcon, Crowd: CrowdIcon, Folk: FolkIcon };

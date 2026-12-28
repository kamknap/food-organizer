const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const IconFridge = () => (
  <svg viewBox="0 0 24 24" {...s}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M6 9.5h12M9 5.5v1.5M9 12.5v3" /></svg>
);
export const IconBook = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M4 4.5h6a2 2 0 0 1 2 2V20a1.5 1.5 0 0 0-1.5-1.5H4z" /><path d="M20 4.5h-6a2 2 0 0 0-2 2V20a1.5 1.5 0 0 1 1.5-1.5H20z" /></svg>
);
export const IconCart = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7" /><circle cx="9.5" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></svg>
);
export const IconCalendar = () => (
  <svg viewBox="0 0 24 24" {...s}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2" /></svg>
);
export const IconMore = () => (
  <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></svg>
);
export const IconHeart = ({ filled = false }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" {...s} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.6 12 20 12 20z" />
  </svg>
);
export const IconX = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IconCheck = () => (
  <svg viewBox="0 0 24 24" {...s} strokeWidth={3}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const IconBack = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M15 5l-7 7 7 7" /></svg>
);
export const IconChat = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5v-3.5H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" /></svg>
);
export const IconSend = () => (
  <svg viewBox="0 0 24 24" {...s}><path d="M12 19V5M6 11l6-6 6 6" /></svg>
);

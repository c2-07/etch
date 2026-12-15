// macOS / Apple Fluid Interface motion curves & critically damped springs

/** Apple's signature fluid deceleration curve (zero overshoot, long silky settle) */
export const MAC_EASE = [0.32, 0.72, 0, 1] as const;

/** Critically damped smooth spring (~420ms settle, zero bounce) — ideal for cards & decks */
export const MAC_SPRING_SMOOTH = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 32,
  mass: 0.9,
};

/** Crisp segmented-control / pill spring (~300ms settle, zero bounce) */
export const MAC_SPRING_CONTROL = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 36,
  mass: 0.8,
};

/** Weighted 3D card flip */
export const MAC_FLIP = {
  duration: 0.48,
  ease: MAC_EASE,
};

/** Modal / sheet entrance & dismissal */
export const MAC_SHEET = {
  duration: 0.34,
  ease: MAC_EASE,
};

/** Accordion / drawer expand & collapse */
export const MAC_DRAWER = {
  duration: 0.32,
  ease: MAC_EASE,
};

/** Subtle tab / view cross-fade */
export const MAC_VIEW = {
  duration: 0.26,
  ease: MAC_EASE,
};

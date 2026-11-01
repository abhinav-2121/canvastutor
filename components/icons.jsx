// Monochrome line icons (currentColor), 24-unit grid.
const base = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

function Icon({ size = 16, children, ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden {...base} {...rest}>
      {children}
    </svg>
  );
}

export const IconLogo = (p) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M4 17c3-1 4-9 8-10s4 6 8 4" />
    <circle cx="19.5" cy="5" r="1.4" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconHistory = (p) => (
  <Icon {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5M12 7v5l3 2" />
  </Icon>
);
export const IconSettings = (p) => (
  <Icon {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Icon>
);
export const IconCode = (p) => (
  <Icon {...p}>
    <path d="M10 20l4-16M18 8l4 4-4 4M6 16l-4-4 4-4" />
  </Icon>
);
export const IconClose = (p) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M18 6L6 18M6 6l12 12" />
  </Icon>
);
export const IconBulb = (p) => (
  <Icon {...p}>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </Icon>
);
export const IconBook = (p) => (
  <Icon {...p}>
    <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z" />
    <path d="M4 19a2 2 0 0 1 2-2h13" />
  </Icon>
);
export const IconCheck = (p) => (
  <Icon {...p} strokeWidth={2.4}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const IconArrowRight = (p) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);
export const IconRefresh = (p) => (
  <Icon {...p}>
    <path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" />
  </Icon>
);
export const IconChevron = ({ up, ...p }) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
  </Icon>
);
export const IconKeyboard = (p) => (
  <Icon {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
    <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9" />
  </Icon>
);
export const IconAlert = (p) => (
  <Icon {...p} strokeWidth={2}>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
  </Icon>
);
export const IconTarget = (p) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
export const IconPen = (p) => (
  <Icon {...p}>
    <path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4z" />
  </Icon>
);
export const IconBox = (p) => (
  <Icon {...p}>
    <rect x="4" y="6" width="16" height="12" rx="2" />
    <path d="M9 12h6" />
  </Icon>
);
export const IconScribble = (p) => (
  <Icon {...p}>
    <path d="M3 15c2-4 3-4 4 0s2 4 4 0 2-4 4 0 2 4 4 0" />
  </Icon>
);
export const IconTrash = (p) => (
  <Icon {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Icon>
);
export const Spinner = ({ size = 14 }) => (
  <Icon size={size} strokeWidth={2.4} className="spin">
    <path d="M21 12a9 9 0 1 1-6.2-8.6" />
  </Icon>
);

import { IconCode, IconHistory, IconLogo, IconSettings } from "./icons";

const STATUS = {
  reading: { label: "Reading your working", tone: "busy" },
  auditing: { label: "Checking your steps", tone: "busy" },
  checking: { label: "Checking your answer", tone: "busy" },
  watching: { label: "Watching quietly", tone: "live" },
  paused: { label: "Auto-check off", tone: "idle" },
  idle: { label: "Ready", tone: "idle" },
};

export default function Rail({ active, onToggle, showDebug, status }) {
  const items = [
    { id: "progress", label: "Progress", Icon: IconHistory },
    { id: "settings", label: "Settings", Icon: IconSettings },
    ...(showDebug ? [{ id: "debug", label: "Debug", Icon: IconCode }] : []),
  ];
  const s = STATUS[status] || STATUS.idle;
  return (
    <nav className="rail" aria-label="Main">
      <div className="rail__logo" title="Canvas Tutor">
        <IconLogo size={17} />
      </div>
      <span className="rail__divider" />
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          className="rail__btn"
          aria-pressed={active === id}
          onClick={() => onToggle(id)}
          title={label}
          aria-label={label}
        >
          <Icon size={18} />
        </button>
      ))}
      <span className="rail__spacer" />
      <span className={`rail__status rail__status--${s.tone}`} title={s.label} aria-label={s.label} role="status" />
    </nav>
  );
}

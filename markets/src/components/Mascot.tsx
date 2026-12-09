export type Mood = "happy" | "sad" | "calm";

export function Mascot({ mood }: { mood: Mood }) {
  const mouth =
    mood === "happy" ? "M62 74q10 12 20 0" : mood === "sad" ? "M62 80q10-10 20 0" : "M64 76h16";
  const cheek = mood === "sad" ? "#9ec9b3" : "#ffb4a8";
  return (
    <svg className="mascot" viewBox="0 0 160 148" aria-hidden="true">
      <ellipse cx="80" cy="138" rx="36" ry="6" fill="#e0b56a" />
      <path
        d="M80 14c20 24 46 42 46 74 0 30-22 48-46 48S34 118 34 88C34 56 60 38 80 14z"
        fill="#fffaf2"
        stroke="#2b241c"
        strokeWidth="4"
      />
      <path
        d="M40 86c8 14 72 16 82-4 2 18-12 36-42 40-28-2-44-20-40-36z"
        fill="#2b241c"
      />
      <path d="M46 46h68" stroke="#d22525" strokeWidth="12" strokeLinecap="round" />
      <circle cx="80" cy="46" r="9" fill="#fff8ee" stroke="#2b241c" strokeWidth="3" />
      <path d="M76 46h8" stroke="#d22525" strokeWidth="2" strokeLinecap="round" />
      <circle className="eye" cx="66" cy="68" r="4.2" fill="#2b241c" />
      <circle className="eye" cx="94" cy="68" r="4.2" fill="#2b241c" />
      <circle cx="54" cy="78" r="5" fill={cheek} />
      <circle cx="106" cy="78" r="5" fill={cheek} />
      <path d={mouth} fill="none" stroke="#2b241c" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M28 96c-10 2-14 12-8 16 8 2 16-6 14-12"
        fill="#fffaf2"
        stroke="#2b241c"
        strokeWidth="3"
      />
      <circle cx="18" cy="112" r="7" fill={mood === "sad" ? "#0e7a45" : "#d22525"} stroke="#2b241c" strokeWidth="3" />
    </svg>
  );
}

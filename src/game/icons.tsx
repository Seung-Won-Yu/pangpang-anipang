const paths = {
  heart:
    "M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.5 2.9c0 6.1-8.5 11.2-8.5 11.2Z",
  star: "m12 3 2.7 5.7 6.2.8-4.6 4.3 1.2 6.2L12 17l-5.5 3 1.2-6.2L3.1 9.5l6.2-.8Z",
  pause: "M7 4.5h3.2v15H7zM13.8 4.5H17v15h-3.2z",
  back: "m14.5 5-7 7 7 7",
  close: "m6 6 12 12M18 6 6 18",
  help: "M9.2 9.2a2.9 2.9 0 1 1 4.1 2.7c-.9.4-1.3 1-1.3 1.9v.4M12 17.6v.1",
  person: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-4 3.4-6.2 7.5-6.2s6.9 2.2 7.5 6.2",
  soundOn: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
  soundOff: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5",
  map: "m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2ZM9 4.5v13M15 6.5v13",
  calendar: "M4.5 6h15v13.5h-15ZM4.5 10.5h15M8.5 3.5V7M15.5 3.5V7M9 15l2 2 4-4",
  ticket: "M3.5 7h17v3.2a1.9 1.9 0 0 0 0 3.6V17h-17v-3.2a1.9 1.9 0 0 0 0-3.6ZM14 7v10",
  bag: "M5.5 8.5h13l1 11.5h-15ZM8.7 8.5a3.3 3.3 0 0 1 6.6 0",
  people:
    "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.8 19.5c.4-3.5 2.9-5.5 6.2-5.5s5.8 2 6.2 5.5M15.8 5a3.3 3.3 0 0 1 0 6.2M17.5 14.3c2.2.6 3.5 2.4 3.8 5.2",
  book: "M12 6.5C9.8 5 7 4.5 3.5 4.5v13.5c3.5 0 6.3.5 8.5 2 2.2-1.5 5-2 8.5-2V4.5c-3.5 0-6.3.5-8.5 2ZM12 6.5V20",
  trophy:
    "M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0ZM7.5 5.5h-3c0 3.5 1 5 3.3 5.2M16.5 5.5h3c0 3.5-1 5-3.3 5.2M12 14v3.5M8.5 20h7M9.5 17.5h5",
  share: "M12 14.5V4M8 7.5 12 3.5l4 4M5 12v7.5h14V12",
  bulb: "M9 17.5h6M10 20.5h4M8.7 14.5a6 6 0 1 1 6.6 0c-.5.4-.8 1-.8 1.7v1.3h-5v-1.3c0-.7-.3-1.3-.8-1.7Z",
  shuffle:
    "M3.5 7h3.2c1.7 0 2.9.8 3.8 2.2l3 5.6c.9 1.4 2.1 2.2 3.8 2.2h3.2M3.5 17h3.2c1.7 0 2.9-.8 3.8-2.2M13.5 9.2c.9-1.4 2.1-2.2 3.8-2.2h3.2M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5",
  hammer: "m10.2 3.6 7.6 7.6-3.4 3.4-7.6-7.6ZM11 10.6l-7.2 7.2 2.6 2.6 7.2-7.2",
  lock: "M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  check: "m5 12.5 4.5 4.5L19 7.5",
  copy: "M9 9h10.5v10.5H9ZM15 9V4.5H4.5V15H9",
  more: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  coin: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8.5v7",
  gift: "M4 9h16v4H4ZM5.5 13v7h13v-7M12 9v11M12 9C9 9 7.5 7.8 7.5 6.2 7.5 3.4 11.5 3.6 12 9ZM12 9c3 0 4.5-1.2 4.5-2.8 0-2.8-4-2.6-4.5 2.8Z",
  crown: "m4 8 4.2 4L12 5.5l3.8 6.5L20 8l-1.6 10.5H5.6Z",
  clock: "M12 4.5a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8.5v4.3l2.8 1.7M9.5 2.5h5",
};

export type IconName = keyof typeof paths;
const FILLED = new Set<IconName>(["heart", "star", "pause"]);

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  const filled = FILLED.has(name);
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

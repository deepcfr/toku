import type { SVGProps } from "react";

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

export type StatusShapeVariant =
  "online" | "offline" | "ghost" | "relay" | "timed" | "blocked";

export function StatusShape({
  variant = "online",
  size = 10,
  pulse = false,
  className = "",
}: {
  variant?: StatusShapeVariant;
  size?: number;
  pulse?: boolean;
  className?: string;
}) {
  const boxStyle = { width: size, height: size };

  if (variant === "online") {
    return (
      <span
        aria-hidden="true"
        style={boxStyle}
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      >
        {pulse ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full border border-lime-600 bg-lime-400 opacity-75 motion-reduce:animate-none" />
        ) : null}
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="relative block size-full"
        >
          <circle
            cx="6"
            cy="6"
            r="4.25"
            fill="#a3e635"
            stroke="#65a30d"
            strokeWidth="1.5"
          />
        </svg>
      </span>
    );
  }

  if (variant === "offline") {
    return (
      <span
        aria-hidden="true"
        style={boxStyle}
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="block size-full"
        >
          <rect
            x="2.8"
            y="2.8"
            width="6.4"
            height="6.4"
            rx="1.4"
            transform="rotate(45 6 6)"
            fill="#e4e4e7"
            stroke="#71717a"
            strokeWidth="1.4"
          />
        </svg>
      </span>
    );
  }

  if (variant === "ghost") {
    return (
      <span
        aria-hidden="true"
        style={boxStyle}
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="block size-full"
        >
          <circle
            cx="6"
            cy="6"
            r="4.25"
            fill="#71717a"
            stroke="#27272a"
            strokeWidth="1.5"
          />
        </svg>
      </span>
    );
  }

  if (variant === "relay") {
    return (
      <span
        aria-hidden="true"
        style={boxStyle}
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      >
        {pulse ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full border border-blue-600 bg-blue-300 opacity-70 motion-reduce:animate-none" />
        ) : null}
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="relative block size-full"
        >
          <circle
            cx="6"
            cy="6"
            r="4.25"
            fill="#93c5fd"
            stroke="#2563eb"
            strokeWidth="1.5"
          />
        </svg>
      </span>
    );
  }

  if (variant === "timed") {
    return (
      <span
        aria-hidden="true"
        style={boxStyle}
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="block size-full"
        >
          <path
            d="M5.1 2.2a1.05 1.05 0 0 1 1.8 0l3.4 5.9a1.05 1.05 0 0 1-.9 1.55H2.6a1.05 1.05 0 0 1-.9-1.55l3.4-5.9Z"
            fill="#fdba74"
            stroke="#ea580c"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      style={boxStyle}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <svg
        viewBox="0 0 12 12"
        fill="none"
        aria-hidden="true"
        className="block size-full"
      >
        <path
          d="M3.8 2h4.4l2.2 4-2.2 4H3.8L1.6 6 3.8 2Z"
          fill="#fda4af"
          stroke="#e11d48"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/** Duotone blue paper plane for Chats & Rooms and replies. */
export function PastelPlaneIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M14 2.2 9.4 13.8l-2.6-4.4L2.2 6.8 14 2.2Z"
        fill="#bfdbfe"
        stroke="#2563eb"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 2.2 6.8 9.4"
        stroke="#2563eb"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Duotone lime bolt for Open Lobby and live matching. */
export function PastelBoltIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M9.1 1.7 3.3 9.1h4.1l-.7 5.2 5.9-7.4H8.5l.6-5.2Z"
        fill="#d9f99d"
        stroke="#65a30d"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Duotone amber mailbox for Anonymous Inbox and /ask handles. */
export function PastelMailboxIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M2.6 11.7V7.4a3.4 3.4 0 0 1 3.4-3.4h3.6a3.4 3.4 0 0 1 3.4 3.4v4.3a.8.8 0 0 1-.8.8H3.4a.8.8 0 0 1-.8-.8Z"
        fill="#fed7aa"
        stroke="#f97316"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 12.5V7.4A3.4 3.4 0 0 0 4.3 4.4"
        stroke="#f97316"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M9.8 4V2.1l2 .7"
        stroke="#f97316"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 12.5v1.8"
        stroke="#f97316"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Duotone indigo megaphone for public rooms and broadcasts. */
export function PastelMegaphoneIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M12.9 2.8v9.4c0 .4-.45.65-.8.42L7.4 9.8H4.2a1.6 1.6 0 0 1-1.6-1.6V6.8a1.6 1.6 0 0 1 1.6-1.6h3.2l4.7-2.82c.35-.23.8.02.8.42Z"
        fill="#c7d2fe"
        stroke="#6366f1"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="m4.8 9.8.7 3.1a.6.6 0 0 0 .58.46h.7a.6.6 0 0 0 .58-.74L6.7 9.8"
        fill="#e0e7ff"
        stroke="#6366f1"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Duotone shield for Push readiness and Sealed X25519 verification. */
export function PastelShieldIcon({
  size = 15,
  active = false,
  className = "",
  ...rest
}: IconProps & { active?: boolean }) {
  const fill = active ? "#bbf7d0" : "#dbeafe";
  const stroke = active ? "#16a34a" : "#2563eb";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M8 1.8 13.1 3.7v4c0 3.3-2.1 5.6-5.1 6.5-3-.9-5.1-3.2-5.1-6.5v-4L8 1.8Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      {active ? (
        <path
          d="m6.1 8 1.35 1.35 2.75-2.75"
          stroke={stroke}
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

/** Duotone rose/pink key for pairing codes and local key fingerprints. */
export function PastelKeyIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <circle
        cx="5.4"
        cy="8"
        r="3.1"
        fill="#fecdd3"
        stroke="#f43f5e"
        strokeWidth="1.45"
      />
      <circle cx="5.4" cy="8" r="0.9" fill="#f43f5e" />
      <path
        d="M8.5 8h5.3m-1.6 0v2.1m-2-2.1v1.5"
        stroke="#f43f5e"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Duotone violet padlock for encrypted channel headers and staging. */
export function PastelLockIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7"
        stroke="#7c3aed"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <rect
        x="3.2"
        y="7"
        width="9.6"
        height="7"
        rx="2"
        fill="#ddd6fe"
        stroke="#7c3aed"
        strokeWidth="1.45"
      />
      <circle cx="8" cy="10.5" r="0.95" fill="#7c3aed" />
    </svg>
  );
}

/** Duotone amber clock for timed group rooms. */
export function PastelClockIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <circle
        cx="8"
        cy="8"
        r="5.6"
        fill="#fef08a"
        stroke="#ca8a04"
        strokeWidth="1.45"
      />
      <path
        d="M8 5v3.2l2.1 1.3"
        stroke="#ca8a04"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Duotone orange rounded warning triangle. */
export function PastelWarningTriangleIcon({
  size = 15,
  className = "",
  ...rest
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path
        d="M6.9 2.9a1.25 1.25 0 0 1 2.2 0l4.6 8a1.25 1.25 0 0 1-1.1 1.88H3.4A1.25 1.25 0 0 1 2.3 10.9l4.6-8Z"
        fill="#fed7aa"
        stroke="#ea580c"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M8 6.3v2.5"
        stroke="#ea580c"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="10.8" r="0.7" fill="#ea580c" />
    </svg>
  );
}

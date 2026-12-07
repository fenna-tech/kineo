import type { ReactNode } from "react";

/*
 * The sidebar's icons, exported unchanged from the design (viewBox, size and path data),
 * with the stroke set to currentColor so they follow the theme. Each sits centred in a
 * square box (16px in the nav, 14px for search, the chevron and sync), like the design.
 */

function IconBox({ box, children }: { box: number; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="inline-flex flex-none items-center justify-center"
      style={{ width: box, height: box }}
    >
      {children}
    </span>
  );
}

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function SearchIcon() {
  return (
    <IconBox box={14}>
      <svg
        width="11.0833"
        height="11.0833"
        viewBox="0 0 11.0833 11.0833"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path
          d="M9.04167 4.95833C9.04167 7.2135 7.2135 9.04167 4.95833 9.04167C2.70317 9.04167 0.875 7.2135 0.875 4.95833C0.875 2.70317 2.70317 0.875 4.95833 0.875C7.2135 0.875 9.04167 2.70317 9.04167 4.95833Z"
          {...STROKE}
        />
        <path d="M10.2083 10.2083L8.16667 8.16667" {...STROKE} />
      </svg>
    </IconBox>
  );
}

export function HomeIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="13.75"
        height="13.75"
        viewBox="0 0 13.75 13.75"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path d="M0.875022 5.875L6.87502 0.875L12.875 5.875" {...STROKE} />
        <path d="M2.20836 5.20833V12.875H11.5417V5.20833" {...STROKE} />
      </svg>
    </IconBox>
  );
}

export function PatientsIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="15.0833"
        height="13.0833"
        viewBox="0 0 15.0833 13.0833"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path
          d="M8.20833 3.54167C8.20833 5.01443 7.01443 6.20833 5.54167 6.20833C4.06891 6.20833 2.875 5.01443 2.875 3.54167C2.875 2.06891 4.06891 0.875 5.54167 0.875C7.01443 0.875 8.20833 2.06891 8.20833 3.54167Z"
          {...STROKE}
        />
        <path
          d="M0.875 12.2083C0.875 9.60833 2.94167 7.54167 5.54167 7.54167C8.14167 7.54167 10.2083 9.60833 10.2083 12.2083"
          {...STROKE}
        />
        <path
          d="M10.2083 0.875C10.9156 0.875 11.5939 1.15595 12.094 1.65605C12.594 2.15615 12.875 2.83442 12.875 3.54167C12.875 4.24891 12.594 4.92719 12.094 5.42728C11.5939 5.92738 10.9156 6.20833 10.2083 6.20833"
          {...STROKE}
        />
        <path d="M14.2083 12.2083C14.2083 10.2083 13.0083 8.54167 11.2083 7.875" {...STROKE} />
      </svg>
    </IconBox>
  );
}

export function InvoicesIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="11.0833"
        height="15.0833"
        viewBox="0 0 11.0833 15.0833"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path d="M0.875 0.875H6.875L10.2083 4.20833V14.2083H0.875V0.875Z" {...STROKE} />
        <path d="M6.20833 0.875V4.875H10.2083" {...STROKE} />
        <path d="M2.875 8.20833H6.875M2.875 10.875H6.875" {...STROKE} />
      </svg>
    </IconBox>
  );
}

export function ReadyToInvoiceIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="13.75"
        height="11.0833"
        viewBox="0 0 13.75 11.0833"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path
          d="M0.875 6.20833H4.20833L5.54167 8.20833H8.20833L9.54167 6.20833H12.875"
          {...STROKE}
        />
        <path
          d="M2.20833 0.875H11.5417L12.875 6.20833V10.2083H0.875V6.20833L2.20833 0.875Z"
          {...STROKE}
        />
      </svg>
    </IconBox>
  );
}

export function FundingIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="13.75"
        height="13.0833"
        viewBox="0 0 13.75 13.0833"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path
          d="M2.20833 2.875H11.5417C12.278 2.875 12.875 3.47195 12.875 4.20833V10.875C12.875 11.6114 12.278 12.2083 11.5417 12.2083H2.20833C1.47195 12.2083 0.875 11.6114 0.875 10.875V4.20833C0.875 3.47195 1.47195 2.875 2.20833 2.875Z"
          {...STROKE}
        />
        <path d="M0.875 5.54167H12.875" {...STROKE} />
        <path d="M3.54167 0.875H10.2083" {...STROKE} />
      </svg>
    </IconBox>
  );
}

export function SettingsIcon() {
  return (
    <IconBox box={16}>
      <svg
        width="12.4167"
        height="12.4167"
        viewBox="0 0 12.4167 12.4167"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block" }}
      >
        <path
          d="M0.875 2.20833H7.54167M0.875 6.20833H3.54167M6.20833 6.20833H11.5417M0.875 10.2083H8.875"
          {...STROKE}
        />
        <path
          d="M10.2083 2.20833C10.2083 2.94471 9.61138 3.54167 8.875 3.54167C8.13862 3.54167 7.54167 2.94471 7.54167 2.20833C7.54167 1.47195 8.13862 0.875 8.875 0.875C9.61138 0.875 10.2083 1.47195 10.2083 2.20833Z"
          {...STROKE}
        />
        <path
          d="M6.20833 6.20833C6.20833 6.94471 5.61138 7.54167 4.875 7.54167C4.13862 7.54167 3.54167 6.94471 3.54167 6.20833C3.54167 5.47195 4.13862 4.875 4.875 4.875C5.61138 4.875 6.20833 5.47195 6.20833 6.20833Z"
          {...STROKE}
        />
        <path
          d="M11.5417 10.2083C11.5417 10.9447 10.9447 11.5417 10.2083 11.5417C9.47195 11.5417 8.875 10.9447 8.875 10.2083C8.875 9.47195 9.47195 8.875 10.2083 8.875C10.9447 8.875 11.5417 9.47195 11.5417 10.2083Z"
          {...STROKE}
        />
      </svg>
    </IconBox>
  );
}

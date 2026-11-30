import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export function DashboardIcon(props: IconProps) {
  return <Icon {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></Icon>;
}

export function MarketIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 19V9m5 10V5m5 14v-7m5 7V8" /></Icon>;
}

export function HeatmapIcon(props: IconProps) {
  return <Icon {...props}><rect x="3" y="3" width="8" height="12" rx="1" /><rect x="13" y="3" width="8" height="7" rx="1" /><rect x="13" y="12" width="4" height="9" rx="1" /><rect x="19" y="12" width="2" height="9" rx="1" /><rect x="3" y="17" width="8" height="4" rx="1" /></Icon>;
}

export function ResearchIcon(props: IconProps) {
  return <Icon {...props}><path d="M5 18V6m0 9 5-5 4 3 5-7" /><circle cx="19" cy="6" r="1.8" /></Icon>;
}

export function TasksIcon(props: IconProps) {
  return <Icon {...props}><path d="M20 7h-7m7 5h-7m7 5h-7M4 7h5m-5 5h5m-5 5h5" /><circle cx="4" cy="7" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="17" r="1" /></Icon>;
}

export function SettingsIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.97 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3v-4h.08A1.7 1.7 0 0 0 4.6 8.94a1.7 1.7 0 0 0-.34-1.88L4.2 7l2.83-2.83.06.06A1.7 1.7 0 0 0 8.97 4.6 1.7 1.7 0 0 0 10 3.04V3h4v.08a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06L19.8 7l-.06.06a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 20.96 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z" /></Icon>;
}

export function SearchIcon(props: IconProps) {
  return <Icon {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></Icon>;
}

export function SyncIcon(props: IconProps) {
  return <Icon {...props}><path d="M20 7v5h-5M4 17v-5h5" /><path d="M18.4 9A7 7 0 0 0 6.1 6.3L4 9m16 6-2.1 2.7A7 7 0 0 1 5.6 15" /></Icon>;
}

export function ArrowUpIcon(props: IconProps) {
  return <Icon {...props}><path d="m5 15 5-5 4 4 5-7" /><path d="M15 7h4v4" /></Icon>;
}

export function ArrowDownIcon(props: IconProps) {
  return <Icon {...props}><path d="m5 9 5 5 4-4 5 7" /><path d="M15 17h4v-4" /></Icon>;
}

export function ChartIcon(props: IconProps) {
  return <Icon {...props}><path d="M4 19h16M6 16V9m4 7V5m4 11v-4m4 4V7" /></Icon>;
}

export function PulseIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 3v18M5 10l7-7 7 7" /><path d="M5 21h14" /></Icon>;
}

export function CloseIcon(props: IconProps) {
  return <Icon {...props}><path d="m6 6 12 12M18 6 6 18" /></Icon>;
}

export function InfoIcon(props: IconProps) {
  return <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Icon>;
}

export function ChevronLeftIcon(props: IconProps) {
  return <Icon {...props}><path d="m15 18-6-6 6-6" /></Icon>;
}

export function ChevronRightIcon(props: IconProps) {
  return <Icon {...props}><path d="m9 18 6-6-6-6" /></Icon>;
}

export function CopyIcon(props: IconProps) {
  return <Icon {...props}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></Icon>;
}

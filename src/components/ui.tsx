import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none";
  const variants: Record<string, string> = {
    primary: "bg-lime text-ink hover:opacity-90",
    secondary: "bg-night2 text-frost hover:bg-night",
    danger: "bg-copper text-ink hover:opacity-90",
    ghost: "bg-transparent text-muted-foreground hover:bg-night2",
  };
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-border bg-night px-3 py-2 text-sm text-frost outline-none placeholder:text-muted-foreground focus:border-lime ${props.className ?? ""}`}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-lg border border-border bg-night px-3 py-2 text-sm text-frost outline-none focus:border-lime ${props.className ?? ""}`}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl bg-night2 p-4 ${className}`}>{children}</div>;
}

export function Label({ children }: { children: ReactNode }) {
  return <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{children}</label>;
}

export function Badge({ children, color = "zinc" }: { children: ReactNode; color?: "zinc" | "lime" | "copper" }) {
  const colors: Record<string, string> = {
    zinc: "bg-night text-muted-foreground",
    lime: "bg-lime/15 text-lime",
    copper: "bg-copper/15 text-copper",
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colors[color]}`}>{children}</span>;
}

export function Spinner() {
  return <div className="h-5 w-5 animate-spin rounded-full border-2 border-night2 border-t-lime" />;
}

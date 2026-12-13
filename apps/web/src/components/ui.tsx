import * as React from "react";
import { cn } from "@/lib/utils";

export function Button({
  className,
  variant = "default",
  wide,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "icon";
  wide?: boolean;
}) {
  return (
    <button
      className={cn(
        variant === "icon" ? "icon-button" : "button",
        variant === "primary" && "primary",
        wide && "wide",
        className,
      )}
      {...props}
    />
  );
}

export function Panel({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return <section className={cn("panel pad", className)} {...props} />;
}

export function Badge({
  className,
  tone,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: string }) {
  return <span className={cn("badge", tone, className)} {...props} />;
}

export function Segmented({
  labels,
  value,
  onChange,
  className,
}: {
  labels: string[];
  value: number;
  onChange: (index: number) => void;
  className?: string;
}) {
  return (
    <div className={cn("segmented", className)}>
      {labels.map((label, index) => (
        <button
          key={label}
          type="button"
          className={index === value ? "active" : ""}
          onClick={() => onChange(index)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function ModeTabs({
  tabs,
  value,
  onChange,
}: {
  tabs: [string, string][];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="mode-tabs">
      {tabs.map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={key === value ? "active" : ""}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  children,
  className,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("field", className)}>
      {label}
      {children}
    </label>
  );
}

export function Check({
  checked,
  onChange,
  label,
  wide,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={cn("check", wide && "wide")}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function CheckButton({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="check"
      aria-pressed={checked}
      onClick={onToggle}
    >
      <span className="box">{checked ? "☑" : "☐"}</span>
      {label}
    </button>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}

export function Select({
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props}>{children}</select>;
}

export function Progress() {
  return (
    <div className="progress">
      <i />
    </div>
  );
}

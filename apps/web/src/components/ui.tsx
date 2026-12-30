import * as React from "react";
import { cn } from "@/lib/utils";
import { Button as Action } from "./ui/button";
import { Card } from "./ui/card";
import { Badge as Tag } from "./ui/badge";
import { Label } from "./ui/label";
import { Switch } from "./ui/switch";
import { Progress as Loading } from "./ui/progress";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import {
  Select as Root,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
export { Input } from "./ui/input";
export { SelectItem } from "./ui/select";

export function Button({
  className,
  variant,
  wide,
  ...props
}: React.ComponentProps<"button"> & {
  variant?: "primary" | "icon";
  wide?: boolean;
}) {
  return (
    <Action
      variant={variant === "primary" ? "default" : "secondary"}
      size={variant === "icon" ? "icon" : "default"}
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
}: React.ComponentProps<typeof Card>) {
  return (
    <Card className={cn("panel pad gap-0 shadow-none", className)} {...props} />
  );
}
export function Badge({
  tone,
  ...props
}: React.ComponentProps<"span"> & { tone?: string }) {
  return <Tag variant="outline" className={cn("badge", tone)} {...props} />;
}
export function ModeTabs({
  tabs,
  label,
  value,
  onChange,
  className = "mode-tabs",
}: {
  tabs: [string, string][];
  label?: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList aria-label={label} className={className}>
        {tabs.map(([key, label]) => (
          <TabsTrigger
            key={key}
            value={key}
            className={key === value ? "active" : ""}
          >
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
export function Segmented({
  labels,
  label,
  value,
  onChange,
  className,
}: {
  labels: string[];
  label?: string;
  value: number;
  onChange: (index: number) => void;
  className?: string;
}) {
  return (
    <ModeTabs
      label={label}
      tabs={labels.map((l, i) => [String(i), l])}
      value={String(value)}
      onChange={(v) => onChange(Number(v))}
      className={cn("segmented", className)}
    />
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
    <Label className={cn("field", className)}>
      {label}
      {children}
    </Label>
  );
}
export function Check({
  checked,
  onChange,
  label,
  wide,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Label className={cn("check", wide && "wide")}>
      <Switch checked={checked} onCheckedChange={onChange} />
      {label}
    </Label>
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
  return <Check checked={checked} onChange={onToggle} label={label} />;
}
export function Select({
  "aria-label": label,
  children,
  ...props
}: React.ComponentProps<typeof Root> & { "aria-label"?: string }) {
  return (
    <Root {...props}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">{children}</SelectContent>
    </Root>
  );
}
export function Progress() {
  return (
    <Loading
      className="loading-progress"
      aria-label="Loading forecast model"
      value={null}
    />
  );
}

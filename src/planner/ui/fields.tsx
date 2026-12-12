import type { InputHTMLAttributes } from "react"
import { cn } from "@/lib/utils"

export function NumInput({
  value,
  onValue,
  className,
  ...rest
}: { value: number | undefined; onValue: (v: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <input
      type="number"
      inputMode="decimal"
      value={value === undefined || Number.isNaN(value) ? "" : value}
      onChange={(e) => onValue(e.target.value === "" ? 0 : Number(e.target.value))}
      className={cn(
        "h-8 w-20 rounded-md border bg-background px-2 text-right tabular-nums outline-none focus:ring-2 focus:ring-primary/30",
        className,
      )}
      {...rest}
    />
  )
}

export function TextInput({
  value,
  onValue,
  className,
  ...rest
}: { value: string; onValue: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <input
      value={value}
      onChange={(e) => onValue(e.target.value)}
      className={cn("h-8 w-32 rounded-md border bg-background px-2 outline-none focus:ring-2 focus:ring-primary/30", className)}
      {...rest}
    />
  )
}

export function Button({ className, variant = "default", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "outline" | "ghost" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors disabled:opacity-50",
        variant === "default" && "bg-primary text-primary-foreground hover:bg-primary/90",
        variant === "outline" && "border bg-background hover:bg-muted",
        variant === "ghost" && "text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
      {...rest}
    />
  )
}

export const th = "sticky top-0 z-10 border-b bg-muted px-2 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground"
export const td = "border-b px-2 py-1 whitespace-nowrap"

export const fmt = (n: number, d = 0) =>
  Number.isFinite(n) ? n.toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d }) : "∞"

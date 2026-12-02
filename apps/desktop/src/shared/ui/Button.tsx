import type { ButtonHTMLAttributes } from "react"

export type ButtonVariant = "default" | "primary" | "danger" | "success" | "ghost"

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  default: "bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-700/80",
  primary: "bg-blue-600/25 border-blue-500/50 text-blue-100 hover:bg-blue-600/40",
  danger: "bg-red-900/50 border-red-600/60 text-red-100 hover:bg-red-800/60",
  success: "bg-emerald-900/50 border-emerald-600/60 text-emerald-100 hover:bg-emerald-800/60",
  ghost: "bg-transparent border-transparent text-slate-300 hover:bg-slate-800/60"
}

export function Button(
  props: ButtonHTMLAttributes<HTMLButtonElement> & {
    readonly variant?: ButtonVariant
    readonly size?: "xs" | "sm"
  }
) {
  const { variant = "default", size = "sm", className = "", type = "button", ...rest } = props
  const sizeClass = size === "xs" ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1 rounded border font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    />
  )
}

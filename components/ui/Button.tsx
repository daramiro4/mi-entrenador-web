import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link, { type LinkProps } from "next/link";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "volt";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export const BUTTON_VARIANT_CLASSES: Record<Variant, string> = {
  // Primario: UNO por vista. Píldora en el color de acento con texto blanco (AA en ambos temas).
  primary: "bg-accent-fill text-on-accent hover:brightness-110 active:brightness-95",
  // Secundario: relleno gris y texto en acento.
  secondary: "bg-fill text-accent hover:bg-[color-mix(in_srgb,var(--fill)_100%,var(--label)_6%)]",
  ghost: "text-accent hover:bg-fill bg-transparent",
  danger: "bg-fill text-danger hover:bg-[color-mix(in_srgb,var(--fill)_100%,var(--label)_6%)]",
  // Antigua acción "técnica" (sincronizar): ahora es un secundario más.
  volt: "bg-fill text-accent hover:bg-[color-mix(in_srgb,var(--fill)_100%,var(--label)_6%)]",
};

const BUTTON_BASE_CLASSES =
  "min-h-12 px-6 py-2.5 rounded-full font-sans font-semibold text-[17px] tracking-[-0.01em] transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer inline-flex items-center justify-center gap-2";

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return (
    <button
      className={`${BUTTON_BASE_CLASSES} ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}

interface LinkButtonProps extends LinkProps {
  variant?: Variant;
  className?: string;
  children?: ReactNode;
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...props
}: LinkButtonProps) {
  return (
    <Link
      className={`${BUTTON_BASE_CLASSES} ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}

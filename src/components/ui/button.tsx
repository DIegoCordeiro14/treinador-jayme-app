"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { UX_WAVE_1 } from "@/lib/ux-flags";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold ring-offset-zinc-950 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-95",
  {
    variants: {
      variant: {
        default:
          "bg-edn-primary text-edn-on-primary font-bold hover:bg-edn-primary-strong shadow-sm hover:shadow-glow-blue-sm",
        outline:
          "border border-zinc-700 bg-transparent text-zinc-100 hover:bg-zinc-800 hover:border-zinc-600",
        ghost:
          "bg-transparent text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100",
        destructive:
          "bg-edn-danger text-edn-on-primary hover:brightness-110",
        secondary:
          "bg-zinc-800 text-zinc-100 hover:bg-zinc-700 border border-zinc-700",
        link:
          "text-edn-primary underline-offset-4 hover:underline hover:text-edn-primary-soft p-0 h-auto",
      },
      // Onda 1 (A-03/DS-08): alvo de toque ≥ 44 px no celular; no desktop mantém o compacto.
      size: UX_WAVE_1
        ? {
            sm: "h-9 md:h-8 px-4 text-xs",
            default: "h-11 md:h-10 px-4 py-2",
            lg: "h-12 px-6 text-base",
            icon: "h-11 w-11 md:h-10 md:w-10",
            "icon-sm": "h-9 w-9 md:h-8 md:w-8",
          }
        : {
            sm: "h-8 px-4 text-xs",
            default: "h-10 px-4 py-2",
            lg: "h-12 px-6 text-base",
            icon: "h-10 w-10",
            "icon-sm": "h-8 w-8",
          },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, children, disabled, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <>
            <svg
              className="h-4 w-4 animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            {children}
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = "Button";

export { Button, buttonVariants };

import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold tracking-[0.01em] select-none cursor-pointer ring-offset-background transition-[transform,background-color,color,border-color,box-shadow,filter,opacity] duration-150 ease-out-expo active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/75 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_14px_hsl(var(--primary)/0.24)] [@media(hover:hover)]:hover:brightness-105 [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_6px_20px_hsl(var(--primary)/0.34)]",
        luxury:
          "bg-gradient-to-r from-[#FFF3C4] via-[#FDE68A] to-amber-400 text-[#120d02] font-black shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_8px_22px_rgba(245,158,11,0.3)] [@media(hover:hover)]:hover:brightness-105 [@media(hover:hover)]:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_26px_rgba(245,158,11,0.4)]",
        glass:
          "border border-white/[0.12] bg-white/[0.04] text-slate-100 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] [@media(hover:hover)]:hover:border-amber-300/50 [@media(hover:hover)]:hover:bg-amber-400/[0.08] [@media(hover:hover)]:hover:text-[#FDE68A]",
        destructive:
          "bg-destructive text-destructive-foreground font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_hsl(var(--destructive)/0.26)] [@media(hover:hover)]:hover:brightness-110",
        outline:
          "border border-border bg-card/60 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] [@media(hover:hover)]:hover:border-primary/50 [@media(hover:hover)]:hover:bg-primary/10 [@media(hover:hover)]:hover:text-foreground",
        secondary:
          "border border-border/70 bg-secondary text-secondary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] [@media(hover:hover)]:hover:bg-secondary/80 [@media(hover:hover)]:hover:border-primary/35",
        ghost:
          "text-foreground/90 [@media(hover:hover)]:hover:bg-primary/10 [@media(hover:hover)]:hover:text-foreground",
        link: "text-primary underline-offset-4 [@media(hover:hover)]:hover:underline active:scale-100",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3 text-xs",
        lg: "h-11 rounded-xl px-7",
        icon: "h-10 w-10 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }

// The button of whenboat.com and the dashboard, shadcn/ui's Button on WhenBoat's
// tokens: blue, radius 10, no shadow, a 2px blue focus ring. In .astro pages, style a link with buttonVariants() (the
// hero's CTA): asChild can't reach children that Astro passes as HTML.
// Rules: docs/marketing/site.md, "Tailwind v4 and shadcn/ui on calm v3".
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap no-underline transition-[background-color,opacity] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:opacity-90",
        ghost: "bg-transparent text-primary hover:bg-accent",
        soft: "bg-accent text-primary hover:opacity-80",
      },
      size: {
        // Each size owns its radius and weight, so no two classes in one
        // button ever set the same property (see lib/utils.ts).
        default: "h-10 rounded-md px-4 text-[16px] font-semibold",
        lg: "h-12 rounded-md px-6 text-[17px] font-semibold",
        icon: "size-11 rounded-full p-0",
        step: "h-[38px] w-10 rounded-[9px] p-0 text-[20px] leading-none",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };

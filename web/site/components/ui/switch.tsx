// The switch of whenboat.com and the dashboard, with shadcn/ui Switch's API and look on WhenBoat's tokens.
// It is blue on and the `control` token off (3:1 or better), drawn on a native button with
// role="switch". Radix's Switch is not used: when server-rendered it adds a
// hidden checkbox with an inline style attribute, which the site's CSP
// (style-src 'self') blocks.
// Rules: docs/marketing/site.md, "Tailwind v4 and shadcn/ui on calm v3".
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

type SwitchProps = Omit<ComponentProps<"button">, "onChange" | "role" | "type"> & {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
};

function Switch({ checked, onCheckedChange, className, onClick, ...props }: SwitchProps) {
  const state = checked ? "checked" : "unchecked";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      data-state={state}
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onCheckedChange?.(!checked);
      }}
      {...props}
    >
      <span
        data-slot="switch-thumb"
        data-state={state}
        className="pointer-events-none block size-4 rounded-full bg-background transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
      />
    </button>
  );
}

export { Switch };

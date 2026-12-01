import * as React from "react"
import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

const Switch = React.forwardRef<HTMLButtonElement, SwitchPrimitive.Root.Props & { size?: "sm" | "default" }>(
  ({ className, size = "default", ...props }, ref) => {
    return (
      <SwitchPrimitive.Root
        ref={ref}
        data-slot="switch"
        data-size={size}
        className={cn(
          "peer group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200 ease-out outline-none after:absolute after:-inset-x-2 after:-inset-y-1.5 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-[size=default]:h-[22px] data-[size=default]:w-[38px] data-[size=default]:p-[2px] data-[size=sm]:h-[16px] data-[size=sm]:w-[28px] data-[size=sm]:p-[1px] data-checked:border-emerald-600/20 data-checked:bg-emerald-600 hover:data-checked:bg-emerald-500 dark:data-checked:border-emerald-400/25 dark:data-checked:bg-emerald-500 dark:hover:data-checked:bg-emerald-400 data-unchecked:border-zinc-300/90 data-unchecked:bg-zinc-200 hover:data-unchecked:bg-zinc-300/80 dark:data-unchecked:border-white/10 dark:data-unchecked:bg-zinc-800 dark:hover:data-unchecked:bg-zinc-700/90 shadow-[inset_0_1px_1px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)] data-disabled:cursor-not-allowed data-disabled:opacity-50",
          className
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb
          data-slot="switch-thumb"
          className="pointer-events-none block rounded-full bg-white shadow-sm ring-1 ring-black/5 dark:ring-black/15 transition-all duration-200 ease-out group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 group-data-[size=default]/switch:data-checked:translate-x-4 group-data-[size=sm]/switch:data-checked:translate-x-3 group-data-[size=default]/switch:data-unchecked:translate-x-0 group-data-[size=sm]/switch:data-unchecked:translate-x-0 data-unchecked:bg-white/95 dark:data-unchecked:bg-zinc-300 data-checked:bg-white data-checked:shadow-md group-active/switch:scale-95"
        />
      </SwitchPrimitive.Root>
    )
  }
)
Switch.displayName = "Switch"

export { Switch }

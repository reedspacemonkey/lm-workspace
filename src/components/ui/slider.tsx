import * as React from "react"
import { Slider as SliderPrimitive } from "@base-ui/react/slider"

import { cn } from "@/lib/utils"

const Slider = React.forwardRef<HTMLDivElement, SliderPrimitive.Root.Props>(
  ({ className, defaultValue, value, min = 0, max = 100, ...props }, ref) => {
    const _values = Array.isArray(value)
      ? value
      : value !== undefined
        ? [value]
        : Array.isArray(defaultValue)
          ? defaultValue
          : defaultValue !== undefined
            ? [defaultValue]
            : [min]

    return (
      <SliderPrimitive.Root
        ref={ref}
        className={cn("data-horizontal:w-full data-vertical:h-full", className)}
        data-slot="slider"
        defaultValue={defaultValue}
        value={value}
        min={min}
        max={max}
        thumbAlignment="edge"
        {...props}
        onValueChange={(v, event) => {
          if (props.onValueChange) {
            const arr = Array.isArray(v) ? v : [v];
            props.onValueChange(arr as any, event);
          }
        }}
      >
        <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col">
          <SliderPrimitive.Track
            data-slot="slider-track"
            className="relative grow overflow-hidden rounded-full bg-primary/20 select-none h-1.5 w-full"
          >
            <SliderPrimitive.Indicator
              data-slot="slider-range"
              className="bg-primary select-none h-full"
            />
          </SliderPrimitive.Track>
          {Array.from({ length: _values.length }, (_, index) => (
            <SliderPrimitive.Thumb
              data-slot="slider-thumb"
              key={index}
              className="z-10 block size-3 shrink-0 rounded-full border border-ring bg-white ring-ring/40 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-2 focus-visible:ring-2 focus-visible:outline-hidden active:ring-2 disabled:pointer-events-none disabled:opacity-50 cursor-grab active:cursor-grabbing"
            />
          ))}
        </SliderPrimitive.Control>
      </SliderPrimitive.Root>
    )
  }
)
Slider.displayName = "Slider"

export { Slider }

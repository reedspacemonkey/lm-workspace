import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogPortal,
  DialogOverlay,
} from "@/components/ui/dialog"
import { SearchIcon, CheckIcon } from "lucide-react"

function Command({
  className,
  filter,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  const defaultFilter = (value: string, search: string): number => {
    const s = search.toLowerCase().trim();
    if (!s) return 1;

    const v = value.toLowerCase();
    
    // Check if value is partitioned with "|"
    if (v.includes("|")) {
      const parts = v.split("|");
      const main = parts[0] || "";
      const aliases = parts[1] || "";
      const desc = parts[2] || "";

      // 1. Direct or prefix match on main (command/label)
      if (main === s) return 1.0;
      if (main.startsWith(s)) return 0.95;
      if (main.startsWith("/" + s)) return 0.92;
      if (main.includes(s)) return 0.85;

      // 2. Match on aliases
      const aliasWords = aliases.split(/\s+/);
      if (aliasWords.some(word => word === s)) return 0.80;
      if (aliasWords.some(word => word.startsWith(s))) return 0.75;
      if (aliases.includes(s)) return 0.70;

      // 3. Match on description/other keywords
      if (desc.includes(s)) return 0.40;

      return 0;
    }

    // Fallback for simple values
    if (v === s) return 1.0;
    if (v.startsWith(s)) return 0.90;
    const words = v.split(/\s+/);
    if (words.some(word => word.startsWith(s))) return 0.80;
    if (v.includes(s)) return 0.50;

    return 0;
  };

  return (
    <CommandPrimitive
      data-slot="command"
      filter={filter || defaultFilter}
      className={cn(
        "flex size-full flex-col overflow-hidden rounded-xl! bg-popover text-popover-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  title?: string
  description?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <Dialog {...props}>
      <DialogPortal>
        <DialogOverlay className="fixed inset-0 isolate z-50 bg-black/55 dark:bg-black/70 duration-200 backdrop-blur-sm" />
        <DialogPrimitive.Popup
          data-slot="command-dialog-popup"
          className={cn(
            "fixed z-50 overflow-hidden outline-none flex flex-col search-dialog-popup",
            className
          )}
          style={{
            position: "fixed",
            top: "15vh",
            left: 0,
            right: 0,
            marginLeft: "auto",
            marginRight: "auto",
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <Command className="p-0 bg-transparent border-0 flex flex-col h-full w-full [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-3 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
            {children}
          </Command>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}

interface CommandInputProps extends React.ComponentProps<typeof CommandPrimitive.Input> {
  paddingMode?: "comfortable" | "compact";
}

function CommandInput({
  className,
  paddingMode = "comfortable",
  ...props
}: CommandInputProps) {
  const isCompact = paddingMode === "compact";
  return (
    <div
      cmdk-input-wrapper=""
      data-slot="command-input-wrapper"
      className={cn(
        "flex items-center border-b border-border/10 shrink-0 bg-muted/10 transition-all duration-200",
        isCompact ? "h-11 px-4" : "h-16 px-6"
      )}
    >
      <SearchIcon className={cn("text-muted-foreground/60 shrink-0 transition-all duration-200", isCompact ? "mr-2 size-4" : "mr-3 size-5")} />
      <CommandPrimitive.Input
        data-slot="command-input"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className={cn(
          "flex h-full w-full bg-transparent outline-none border-none ring-0 focus:ring-0 focus:outline-none focus-visible:ring-0 placeholder:text-muted-foreground/45 text-foreground disabled:cursor-not-allowed disabled:opacity-50 font-sans transition-all duration-200",
          isCompact ? "py-2 text-[13.5px]" : "py-4.5 text-[15.5px]",
          className
        )}
        {...props}
      />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn("py-6 text-center text-sm", className)}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-muted/80 data-[selected=true]:bg-muted/80 data-selected:text-foreground data-[selected=true]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-selected:*:[svg]:text-foreground data-[selected=true]:*:[svg]:text-foreground",
        className
      )}
      {...props}
    >
      {children}
      <CheckIcon className="ml-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100" />
    </CommandPrimitive.Item>
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto text-[11px] font-mono tabular-nums tracking-wider text-muted-foreground group-data-selected/command-item:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}

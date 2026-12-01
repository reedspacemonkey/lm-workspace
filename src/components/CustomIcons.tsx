import React from "react";

interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
}

export const SemanticMapIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Outer relational network boundary orbits */}
      <circle cx="12" cy="12" r="9" className="stroke-primary/20" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx="12" cy="12" r="5" className="stroke-primary/30" strokeWidth="1" />

      {/* Central multi-layered hub diamond */}
      <path d="M12 8l3 4-3 4-3-4z" className="fill-primary/10 stroke-primary" strokeWidth="2" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />

      {/* Dynamic floating semantic nodes */}
      <circle cx="6" cy="6" r="2" className="fill-background stroke-foreground" strokeWidth="1.5" />
      <circle cx="18" cy="6" r="2" className="fill-primary stroke-primary" strokeWidth="1" />
      <circle cx="5" cy="17" r="1.5" fill="currentColor" />
      <circle cx="19" cy="17" r="2" className="fill-background stroke-primary" strokeWidth="1.5" />
      <circle cx="12" cy="4" r="1.2" fill="currentColor" opacity="0.8" />
      <circle cx="12" cy="20" r="1.2" fill="currentColor" opacity="0.8" />

      {/* High-precision connection links */}
      <line x1="12" y1="8" x2="6" y2="6" strokeWidth="1.2" opacity="0.5" />
      <line x1="12" y1="8" x2="18" y2="6" strokeWidth="1.2" className="stroke-primary" opacity="0.7" />
      <line x1="12" y1="16" x2="5" y2="17" strokeWidth="1.2" opacity="0.5" />
      <line x1="12" y1="16" x2="19" y2="17" strokeWidth="1.2" className="stroke-primary" opacity="0.7" />
      <line x1="6" y1="6" x2="12" y2="4" strokeWidth="0.8" strokeDasharray="1 1" opacity="0.4" />
      <line x1="18" y1="6" x2="12" y2="4" strokeWidth="0.8" strokeDasharray="1 1" opacity="0.4" />
      
      {/* Multi-hop lateral relations */}
      <path d="M6 8v7" strokeWidth="0.8" strokeDasharray="2 2" opacity="0.4" />
      <path d="M18 8v7" strokeWidth="0.8" strokeDasharray="2 2" className="stroke-primary" opacity="0.4" />
    </svg>
  );
};

export const BenchmarkingIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Precision speedometer scale ticks */}
      <path d="M4.5 17.5a8.5 8.5 0 1 1 15 0" strokeWidth="1.5" strokeDasharray="1 1.5" />
      <path d="M3 16a10 10 0 1 1 18 0" strokeWidth="1" className="stroke-primary/40" />

      {/* Speedometer sub-dial concentric line */}
      <path d="M8 15a4.5 4.5 0 0 1 8 0" strokeWidth="1.2" opacity="0.4" />

      {/* Speed dial cardinal indicators */}
      <line x1="12" y1="2" x2="12" y2="4.5" strokeWidth="2.5" className="stroke-primary" />
      <line x1="3" y1="12" x2="5.5" y2="12" strokeWidth="2" />
      <line x1="18.5" y1="12" x2="21" y2="12" strokeWidth="2" />
      <line x1="5.64" y1="5.64" x2="7.4" y2="7.4" strokeWidth="1.5" />
      <line x1="16.6" y1="7.4" x2="18.36" y2="5.64" strokeWidth="1.5" />

      {/* Central performance pin hub */}
      <circle cx="12" cy="13" r="2.5" className="fill-background stroke-primary" strokeWidth="1.5" />

      {/* Performance speed needles */}
      <line x1="12" y1="13" x2="18" y2="7" strokeWidth="2.2" className="stroke-primary" />
      <line x1="12" y1="13" x2="8.5" y2="8.5" strokeWidth="1.5" opacity="0.35" />
    </svg>
  );
};

export const BespokeThinkingIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Outer concentric reasoning orbits */}
      <circle cx="12" cy="12" r="9" className="stroke-primary/10" strokeWidth="1" />
      <circle cx="12" cy="12" r="6" className="stroke-primary/30" strokeWidth="1.2" strokeDasharray="3 2" />

      {/* Glowing deep-reasoning central core */}
      <circle cx="12" cy="12" r="3" className="fill-primary/10 stroke-primary" strokeWidth="2" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />

      {/* Radiating logical neural-nodes */}
      <circle cx="12" cy="3" r="1.5" fill="currentColor" />
      <circle cx="12" cy="21" r="1.5" fill="currentColor" />
      <circle cx="3" cy="12" r="1.5" fill="currentColor" />
      <circle cx="21" cy="12" r="1.5" fill="currentColor" />
      <circle cx="5.64" cy="5.64" r="1.5" fill="currentColor" opacity="0.7" />
      <circle cx="18.36" cy="18.36" r="1.5" fill="currentColor" opacity="0.7" />
      <circle cx="18.36" cy="5.64" r="1.5" fill="currentColor" opacity="0.7" />
      <circle cx="5.64" cy="18.36" r="1.5" fill="currentColor" opacity="0.7" />

      {/* Synapse connections to outer reasoning ring */}
      <line x1="12" y1="5" x2="12" y2="9" strokeWidth="1.2" opacity="0.5" />
      <line x1="12" y1="15" x2="12" y2="19" strokeWidth="1.2" opacity="0.5" />
      <line x1="5" y1="12" x2="9" y2="12" strokeWidth="1.2" opacity="0.5" />
      <line x1="15" y1="12" x2="19" y2="12" strokeWidth="1.2" opacity="0.5" />
    </svg>
  );
};

export const SandboxWorkspaceIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Dashed outer sandbox/container bounds */}
      <rect x="2" y="2" width="20" height="20" rx="4.5" strokeWidth="1.5" strokeDasharray="3 3"/>
      {/* Secured Virtual folder shape */}
      <path d="M6 7.5h3.5l1.5 1.5H17.5c.8 0 1.5.7 1.5 1.5v6.5c0 .8-.7 1.5-1.5 1.5H6.5c-.8 0-1.5-.7-1.5-1.5V9c0-.8.7-1.5 1.5-1.5z" strokeWidth="1.5" />
      {/* Code terminal symbol inside folder */}
      <path d="M8.5 12.5l1.5 1.2-1.5 1.2" strokeWidth="1.5" />
      <line x1="11.5" y1="15" x2="14.5" y2="15" strokeWidth="1.5" />
    </svg>
  );
};

export const GoogleGIcon = ({
  className,
  monochrome = false,
  ...props
}: IconProps & { monochrome?: boolean }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path
        fill={monochrome ? "currentColor" : "#EA4335"}
        d="M24 9.5c3.54 0 6.7 1.22 9.19 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill={monochrome ? "currentColor" : "#4285F4"}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill={monochrome ? "currentColor" : "#FBBC05"}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill={monochrome ? "currentColor" : "#34A853"}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
};

export const AgenticSandboxIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Microchip Outer Frame with rounded corners */}
      <rect x="5" y="5" width="14" height="14" rx="3" strokeWidth="1.8" />
      
      {/* Pins sticking out of chip frame */}
      <line x1="9" y1="2" x2="9" y2="5" strokeWidth="1.8" />
      <line x1="15" y1="2" x2="15" y2="5" strokeWidth="1.8" />
      <line x1="9" y1="19" x2="9" y2="22" strokeWidth="1.8" />
      <line x1="15" y1="19" x2="15" y2="22" strokeWidth="1.8" />
      
      <line x1="2" y1="9" x2="5" y2="9" strokeWidth="1.8" />
      <line x1="2" y1="15" x2="5" y2="15" strokeWidth="1.8" />
      <line x1="19" y1="9" x2="22" y2="9" strokeWidth="1.8" />
      <line x1="19" y1="15" x2="22" y2="15" strokeWidth="1.8" />
      
      {/* Central processor cluster core */}
      <circle cx="12" cy="12" r="3.5" strokeWidth="1.5" />
      
      {/* Dynamic feedback orbits */}
      <path d="M12 8.5 A 3.5 3.5 0 0 1 15.5 12" stroke="currentColor" strokeWidth="1.5" strokeDasharray="1 1" />
      <path d="M12 15.5 A 3.5 3.5 0 0 1 8.5 12" stroke="currentColor" strokeWidth="1.5" strokeDasharray="1 1" />
      
      {/* Center glowing ignition core dot */}
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
};

export const BespokeFolderIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Back Layer of Folder */}
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      {/* Front Accent Pocket to give a detailed 3D feel */}
      <path d="M2 10h20v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" fill="currentColor" fillOpacity="0.1" />
      {/* Tiny decorative status notch */}
      <circle cx="18" cy="15" r="1" fill="currentColor" stroke="none" className="text-primary" />
    </svg>
  );
};

export const BespokeChatIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Conversation bubble with rounded smooth corners */}
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      {/* Micro text tracks inside to represent dialogue content */}
      <line x1="9" y1="9.5" x2="15" y2="9.5" strokeWidth="1.5" opacity="0.6" />
      <line x1="9" y1="13.5" x2="13" y2="13.5" strokeWidth="1.5" opacity="0.4" />
    </svg>
  );
};

export const BespokeDocumentIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Folded Sheet of Paper outline */}
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      {/* Folded corner tab */}
      <polyline points="14 2 14 8 20 8" />
      {/* Decorative content rows */}
      <line x1="8" y1="12" x2="16" y2="12" strokeWidth="1.5" opacity="0.7" />
      <line x1="8" y1="16" x2="14" y2="16" strokeWidth="1.5" opacity="0.4" />
    </svg>
  );
};

export const BespokePinIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Real pushpin SVG */}
      <line x1="12" y1="17" x2="12" y2="22" />
      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.89A4 4 0 0 1 14 9V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v5a4 4 0 0 1-2.11 3.56l-1.78.89A2 2 0 0 0 5 15.24Z" />
    </svg>
  );
};

export const BespokeArchiveIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Storage Cabinet Box */}
      <rect x="3" y="4" width="18" height="18" rx="2" />
      {/* Bevel divider */}
      <line x1="3" y1="10" x2="21" y2="10" />
      {/* Archive handles */}
      <path d="M10 14h4" />
      <path d="M10 7h4" />
    </svg>
  );
};

export const BespokeTOCIcon = ({ className, ...props }: IconProps) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {/* Outline index structure */}
      <line x1="9" y1="6" x2="20" y2="6" strokeWidth="2" />
      <line x1="9" y1="12" x2="18" y2="12" strokeWidth="2" />
      <line x1="9" y1="18" x2="20" y2="18" strokeWidth="2" />
      {/* Indicator dots representing outlines */}
      <circle cx="5" cy="6" r="1.5" fill="currentColor" stroke="none" className="text-primary" />
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" className="text-primary/70" />
      <circle cx="5" cy="18" r="1.5" fill="currentColor" stroke="none" className="text-primary/40" />
    </svg>
  );
};

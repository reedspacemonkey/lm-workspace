/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

declare module "react-geogebra" {
  import type { ComponentType } from "react";

  export interface GeogebraProps {
    id?: string;
    appName?: "graphing" | "geometry" | "3d" | "classic" | "suite" | "scientific";
    width?: number | string;
    height?: number | string;
    showMenuBar?: boolean;
    showToolBar?: boolean;
    showAlgebraInput?: boolean;
    showResetIcon?: boolean;
    enableLabelDrags?: boolean;
    enableShiftDragZoom?: boolean;
    reloadOnPropChange?: boolean;
    debug?: boolean;
    appletOnLoad?: () => void;
    onReady?: () => void;
    LoadComponent?: ComponentType<Record<string, never>>;
  }

  const Geogebra: ComponentType<GeogebraProps>;
  export default Geogebra;
}

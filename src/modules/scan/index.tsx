import { ScanLine } from "lucide-react";
import type { ModuleDef } from "../../app/modules";

const scan: ModuleDef = {
  // The camera library is large; load it only when someone opens the scanner.
  routes: [{ path: "/scan", lazy: async () => ({ Component: (await import("./ScanPage")).default }) }],
  nav: [{ to: "/scan", labelKey: "scan:nav", icon: ScanLine, group: "work",
      order: 15, mobileTab: true }],
};
export default scan;

"use client";

import { createContext, useContext } from "react";

/**
 * Where a page may put its own content in the portal sidebar, in place of
 * the main menu (the Ask TIBYAN page shows its conversations there).
 */
export interface SidebarSlots {
  /** Elements to render into: the sidebar and, when open, the mobile menu */
  slots: HTMLElement[];
  /** Closes the mobile menu, after choosing something in it */
  closeMenu: () => void;
}

export const SidebarSlotContext = createContext<SidebarSlots | null>(null);

export function useSidebarSlots() {
  return useContext(SidebarSlotContext);
}

/** Открытые шторки: кто сейчас лежит поверх экранов и смонтирован ли корень (SheetHost). */
import type { ReactNode } from "react";
import { create } from "zustand";

interface Layer { id: string; node: ReactNode }
interface HostState { mounted: boolean; layers: Layer[] }

export const useSheetHost = create<HostState>(() => ({ mounted: false, layers: [] }));

export function putSheet(id: string, node: ReactNode): void {
  useSheetHost.setState(s => {
    const at = s.layers.findIndex(l => l.id === id);
    if (at < 0) return { layers: [...s.layers, { id, node }] };
    const layers = s.layers.slice();
    layers[at] = { id, node };
    return { layers };
  });
}

export function dropSheet(id: string): void {
  useSheetHost.setState(s => ({ layers: s.layers.filter(l => l.id !== id) }));
}

/** Открыта ли сейчас хоть одна шторка: экран под ней прячется от чтения вслух. */
export const useSheetOpen = (): boolean => useSheetHost(s => s.layers.length > 0);

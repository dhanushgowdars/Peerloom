// A modal dialog covers everything that is not inside it. So what floats (a menu, a list, a tip)
// is added to the dialog that it was opened from, and otherwise to the page.
import { createContext, useContext } from "react";

export const Layer = createContext<HTMLElement | null>(null);
export const useLayer = () => useContext(Layer) ?? undefined;

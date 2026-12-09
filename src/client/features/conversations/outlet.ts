import { createContext } from "react";
// A portal preserves the DSH Session scope while giving Chat its own scrollport.
export const ChatOutlet = createContext<HTMLElement | null>(null);

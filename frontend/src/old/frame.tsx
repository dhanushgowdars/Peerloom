// Shows a page of the earlier interface inside the new one, until its screen is built.
import type { ReactNode } from "react";
import { Messages } from "./ui";
import "./old.css";

export const Old = ({ children }: { children: ReactNode }) => (
  <div className="old">
    {children}
    <Messages />
  </div>
);

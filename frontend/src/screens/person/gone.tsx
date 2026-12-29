// Nobody can be shown at this address. Why is not known, so nothing more is said.
import type { ReactNode } from "react";
import { PageHead } from "../../ui";

export function Gone({ text, children }: { text: string; children: ReactNode }) {
  return (
    <>
      <PageHead title="This person cannot be seen now" />
      <div className="person-gone">
        <p>{text}</p>
        {children}
      </div>
    </>
  );
}

import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import type { Reason, SkillRef } from "./types";
import { count, DAYS, zoneName } from "./ui";

const ICONS: Partial<Record<Reason["code"], IconName>> = {
  teaches_skill: "teach",
  related_skill: "links",
  level_above: "level",
  serves_goal: "goal",
  shared_time: "clock",
  can_swap: "swap",
  no_shared_time: "clock",
};

export const Offer = ({ children }: { children: ReactNode }) => (
  <span className="tag offer">{children}</span>
);
export const Want = ({ children }: { children: ReactNode }) => (
  <span className="tag want">{children}</span>
);

/** Say why, in words. The API sends facts, never a score. */
function words(reason: Reason, zone?: string): ReactNode {
  const skill = (one?: SkillRef) => one?.name ?? "";
  switch (reason.code) {
    case "teaches_skill":
      return <>Teaches {reason.skills.map(skill).join(", ")}</>;
    case "related_skill":
      return (
        <>
          Related skill: teaches {skill(reason.skills[0])}, related to {skill(reason.skills[1])}
        </>
      );
    case "level_above":
      return <>{count(reason.levels ?? 0, "level")} above you, by their own account</>;
    case "serves_goal":
      return <>Fits your goal: {reason.goals.join("; ")}</>;
    case "shared_time":
      return (
        <>
          Both free:{" "}
          {reason.times.map((t) => `${DAYS[t.weekday]} ${t.start} to ${t.end}`).join(", ")}
          {zone && <span className="soft"> ({zoneName(zone)})</span>}
        </>
      );
    case "can_swap":
      return (
        <>
          Wants to learn what you teach: <Want>{reason.skills.map(skill).join(", ")}</Want>
        </>
      );
    case "no_shared_time":
      return <>No shared free time is known. You can still suggest a time.</>;
  }
}

export function Reasons({ reasons, zone }: { reasons: Reason[]; zone?: string }) {
  return (
    <ul className="reasons">
      {reasons.map((reason) => (
        <li key={reason.code} className={reason.code === "no_shared_time" ? "soft" : undefined}>
          <Icon name={ICONS[reason.code] ?? "check"} size={18} />
          <span>{words(reason, zone)}</span>
        </li>
      ))}
    </ul>
  );
}

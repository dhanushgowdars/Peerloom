// What the server gives to other members about me, and nothing else.
import { useSpace } from "../../app/space";
import type { About } from "../../contracts";
import { useData, useLists } from "../../lib/data";
import { languageName, nameIn } from "../../lib/names";
import type { HeldSkill, Ref } from "../../types";
import { LevelMeter, Place, Portrait, Show, SkillTag } from "../../ui";

export type Seen = Ref & { role: string; skills: HeldSkill[]; about: About | null };

export function AsOthers() {
  const space = useSpace();
  const lists = useLists().data;
  const seen = useData<Seen>(`${space.api}/members/${space.my_membership_id}`);
  return (
    <Show of={seen}>
      {(me) => {
        const { about } = me;
        const side = (way: "learn" | "teach") =>
          me.skills.filter((held) => held.direction === way);
        const facts: [string, React.ReactNode][] = about
          ? [
              [
                "Studies",
                [
                  about.department && nameIn(lists?.departments, about.department),
                  about.semester && `semester ${about.semester}`,
                  about.institution,
                ]
                  .filter(Boolean)
                  .join(", "),
              ],
              ["Languages", about.languages.map((one) => languageName(one.code)).join(", ")],
              ["Interests", about.interests.map((c) => nameIn(lists?.interests, c)).join(", ")],
              [
                "Meets",
                about.meeting_preference &&
                  (about.meeting_preference === "online" ? "Online" : "In person"),
              ],
            ]
          : [];
        return (
          <div className="profile-others">
            <Portrait of={me} size="fill" />
            <div>
              <h3>{me.display_name}</h3>
              {about && <Place city={about.city} country={about.country_code} />}
              {(["teach", "learn"] as const).map(
                (way) =>
                  side(way).length > 0 && (
                    <div key={way} className="profile-others-skills">
                      <h4>{way === "teach" ? "Can teach" : "Wants to learn"}</h4>
                      <ul>
                        {side(way).map((held) => (
                          <li key={held.skill.id}>
                            <SkillTag way={way}>{held.skill.name}</SkillTag>
                            <LevelMeter level={held.level} target={held.target_level} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ),
              )}
              <dl>
                {facts
                  .filter(([, value]) => value)
                  .map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
              {!about && <p className="soft">They see nothing more about you.</p>}
              <p className="soft">Your week, your goals and your email are not shown.</p>
            </div>
          </div>
        );
      }}
    </Show>
  );
}

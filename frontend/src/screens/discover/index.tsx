import { useRoute } from "../../app/routes";
import { useSpaces } from "../../app/space";
import { firstName } from "../../lib/names";
import { PageHead, Segmented } from "../../ui";
import { Beyond } from "./beyond";
import { choose, useKind } from "./choices";
import { InCommunity } from "./community";
import { useContacts } from "./contacts";
import "./discover.css";

const TITLES = {
  any: "People who fit you",
  mentor: "Who can teach you",
  together: "Who is learning it too",
  exchange: "Who could swap with you",
  can_help: "Who you can teach",
};

/** One page with two reaches. Without a community there is still everyone outside of one. */
export default function Discover() {
  const { space } = useSpaces();
  const { query } = useRoute();
  const kind = useKind();
  const contacts = useContacts();
  const beyond = !space || query.get("reach") === "beyond";
  const waiting = contacts.data?.items.filter(
    (one) => one.status === "pending" && !one.i_sent,
  ).length;
  const partner = space?.partner && firstName(space.partner.display_name);
  return (
    <div className="discover">
      <PageHead
        title={partner && !beyond ? `You and ${partner}` : TITLES[kind]}
        aside={
          space && (
            <Segmented
              label="Where to look"
              value={beyond ? "beyond" : "community"}
              options={[
                { value: "community", label: partner ? `With ${partner}` : "My community" },
                {
                  value: "beyond",
                  label: (
                    <>
                      Beyond it
                      {Boolean(waiting) && (
                        <span className="ui-count">
                          {waiting}
                          <span className="unseen"> waiting for you</span>
                        </span>
                      )}
                    </>
                  ),
                },
              ]}
              onChange={(next) =>
                choose({
                  reach: next === "beyond" ? "beyond" : null,
                  scope: null,
                  language: null,
                  sort: null,
                  // Only the search beyond a community knows this kind.
                  kind: kind === "any" || kind === "can_help" ? null : kind,
                })
              }
            />
          )
        }
      />
      {beyond ? <Beyond /> : <InCommunity space={space} />}
    </div>
  );
}

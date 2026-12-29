import { linksFor, useRoute } from "../../app/routes";
import { useSpaces } from "../../app/space";
import { Old } from "../../old/frame";
import { SpacesPage } from "../../old/spaces";
import { Icon, PersonChip, Show, Skeleton } from "../../ui";
import "./switcher.css";

/** What the name of the community in the bar opens. The shell draws the panel around it. */
export function SwitcherPanel({ close }: { close: () => void }) {
  const { space, spaces, pairs } = useSpaces();
  const open = pairs.data?.items.filter((pair) => !pair.ended) ?? [];
  return (
    <div className="switcher">
      <Show of={spaces} small waiting={<Skeleton shape="row" times={2} />}>
        {({ items }) => (
          <ul>
            {items.map((one) => (
              <li key={one.id}>
                <a
                  href={linksFor(one.id).home}
                  aria-current={one.id === space?.id ? "true" : undefined}
                  onClick={close}
                >
                  <span>
                    <b>{one.name}</b>
                    {one.my_role === "organiser" && <small>You are an organiser</small>}
                  </span>
                  {one.id === space?.id && <Icon name="check" />}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Show>
      {open.length > 0 && (
        <>
          <h3>Just the two of you</h3>
          <ul>
            {open.map((pair) => (
              <li key={pair.space_id}>
                <a
                  href={linksFor(pair.space_id).home}
                  aria-current={pair.space_id === space?.id ? "true" : undefined}
                  onClick={close}
                >
                  <PersonChip of={pair.partner} size="s" />
                  {pair.space_id === space?.id && <Icon name="check" />}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <a className="switcher-more" href={linksFor(null).communities} onClick={close}>
        <Icon name="plus" /> Join or start a community
      </a>
    </div>
  );
}

/** The whole page, at #/communities, and at #/join/<code> with a code filled in. */
export default function Communities() {
  const { key, arg } = useRoute();
  return (
    <Old>
      <SpacesPage code={key.startsWith("join/") ? (arg ?? undefined) : undefined} fresh={false} />
    </Old>
  );
}

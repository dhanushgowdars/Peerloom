import { linksFor } from "../../app/routes";
import { useAction } from "../../lib/action";
import { remove } from "../../lib/api";
import { useData } from "../../lib/data";
import { Button, EmptyState, Icon, LinkButton, Portrait, Refused, Show, say } from "../../ui";
import { useLinks } from "../../app/space";

type Block = { id: string; name: string };

// The name is what I saw when I blocked them. They may have another name
// elsewhere, and nothing on this page says so.
function One({ block }: { block: Block }) {
  const { busy, error, run } = useAction();
  return (
    <li>
      <Portrait of={{ display_name: block.name }} />
      <b>{block.name}</b>
      <Button
        look="soft"
        size="s"
        aria-label={`Unblock ${block.name}`}
        busy={busy}
        onClick={() =>
          void run(async () => {
            await remove(`/blocks/${block.id}`);
            say(`${block.name} is unblocked.`);
          })
        }
      >
        Unblock
      </Button>
      <Refused error={error} />
    </li>
  );
}

export function Blocked() {
  const blocks = useData<{ items: Block[] }>("/blocks");
  const links = useLinks();
  return (
    <>
      <Show of={blocks}>
        {({ items }) =>
          items.length ? (
            <ul className="settings-blocked">
              {items.map((block) => (
                <One key={block.id} block={block} />
              ))}
            </ul>
          ) : (
            <EmptyState
              title="You have not blocked anyone"
              action={
                <LinkButton look="soft" href={links.discover()}>
                  Go to Discover
                </LinkButton>
              }
            >
              You can block someone on their page, or where they wrote to you.
            </EmptyState>
          )
        }
      </Show>
      <section>
        <h2>What a block does</h2>
        <ul className="settings-points">
          <li>
            <Icon name="block" />
            It works everywhere: in every community and in discovery. You are not suggested to each
            other, and neither of you can ask the other for anything.
          </li>
          <li>
            <Icon name="link" />
            You both stay members of communities that you share. Past sessions, and sessions agreed
            there, stay. A private pair ends.
          </li>
          <li>
            <Icon name="hidden" />
            They are not told.
          </li>
          <li>
            <Icon name="undo" />
            Unblocking does not bring back a pair or a request that was closed.
          </li>
        </ul>
        <p>
          If someone did something wrong, report them on their page.{" "}
          <a href={linksFor(null).how}>Read who sees what</a>
        </p>
      </section>
    </>
  );
}

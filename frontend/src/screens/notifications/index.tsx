import type { Notice } from "../../contracts";
import { useData } from "../../lib/data";
import { EmptyState, Show } from "../../ui";

/** What the bell opens. The shell draws the panel around it, with its heading. */
export default function Notifications(_props: { close: () => void }) {
  const notices = useData<{ items: Notice[]; unread: number }>("/me/notifications");
  return (
    <Show of={notices} small>
      {({ items }) =>
        items.length === 0 ? (
          <EmptyState small title="Nothing new">
            You see here when someone answers you, or asks you something.
          </EmptyState>
        ) : (
          <p>{items.length} notifications</p>
        )
      }
    </Show>
  );
}

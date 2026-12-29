import { linksFor, useRoute } from "../../app/routes";
import { useSession } from "../../app/session";
import { EntryPage } from "../../old/entry";
import { Old } from "../../old/frame";

/** Two addresses, one screen: #/sign-in and #/register. Also shown for any page behind it. */
export default function Entry() {
  const { enter } = useSession();
  const creating = useRoute().key === "register";
  return (
    <Old>
      <EntryPage
        key={String(creating)}
        creating={creating}
        enter={(answer, isNew) =>
          enter(answer, isNew && creating ? linksFor(null).welcome() : undefined)
        }
      />
    </Old>
  );
}

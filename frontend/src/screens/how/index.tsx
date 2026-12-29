import { useSession } from "../../app/session";
import { Old } from "../../old/frame";
import { HowPage } from "../../old/how";

export default function How() {
  const { me } = useSession();
  return (
    <Old>
      <HowPage signedIn={Boolean(me)} />
    </Old>
  );
}

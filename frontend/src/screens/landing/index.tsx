import { useSession } from "../../app/session";
import { Old } from "../../old/frame";
import { LandingPage } from "../../old/landing";

export default function Landing() {
  const { enter } = useSession();
  return (
    <Old>
      <LandingPage enter={enter} />
    </Old>
  );
}

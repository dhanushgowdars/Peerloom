import { useSpace } from "../../app/space";
import { ConnectionsPage } from "../../old/connections";
import { Old } from "../../old/frame";

export default function Connections() {
  const space = useSpace();
  return (
    <Old>
      <ConnectionsPage space={space} />
    </Old>
  );
}

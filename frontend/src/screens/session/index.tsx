import { useRoute } from "../../app/routes";
import { useSpace } from "../../app/space";
import { Old } from "../../old/frame";
import { SessionPage } from "../../old/sessions";

export default function Session() {
  const space = useSpace();
  const { arg } = useRoute();
  return (
    <Old>
      <SessionPage space={space} id={arg ?? ""} />
    </Old>
  );
}

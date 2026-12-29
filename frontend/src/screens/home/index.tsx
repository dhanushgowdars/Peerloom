import { useSpace, useSpaces } from "../../app/space";
import { Old } from "../../old/frame";
import { HomePage } from "../../old/home";

export default function Home() {
  const space = useSpace();
  const { waiting } = useSpaces();
  return (
    <Old>
      <HomePage space={space} waiting={waiting} />
    </Old>
  );
}

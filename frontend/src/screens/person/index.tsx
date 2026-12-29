import { useRoute } from "../../app/routes";
import { useLinks, useSpaces } from "../../app/space";
import { EmptyState, LinkButton } from "../../ui";
import { MemberPage } from "./member";
import { OutsidePage } from "./outside";
import "./person.css";

/** "people/<membership>" is someone in this space, "found/<public id>" is someone outside. */
export default function Person() {
  const { space } = useSpaces();
  const { arg, key } = useRoute();
  const links = useLinks();
  if (arg && /(^|\/)found\//.test(key)) return <OutsidePage key={arg} id={arg} />;
  if (arg && space) return <MemberPage key={arg} space={space} id={arg} />;
  return (
    <EmptyState
      title="Nobody is chosen"
      action={<LinkButton href={links.discover()}>Find people</LinkButton>}
    >
      This address names no person.
    </EmptyState>
  );
}

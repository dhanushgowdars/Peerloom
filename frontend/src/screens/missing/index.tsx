import { useSpaces } from "../../app/space";
import { linksFor } from "../../app/routes";
import { LinkButton, Portrait } from "../../ui";
import "./missing.css";

/** Also for an address that never existed. Someone without a community still gets a way on. */
export default function Missing() {
  const { space } = useSpaces();
  const links = linksFor(space?.id ?? null);
  return (
    <div className="missing">
      <div>
        <h1>There is no page here</h1>
        <p>The address may be cut off, or what it led to was removed.</p>
        <div>
          <LinkButton href={space ? links.home : links.communities}>
            {space ? "Go to Home" : "Go to your communities"}
          </LinkButton>
          {space && (
            <LinkButton look="clear" href={links.discover()}>
              Find people
            </LinkButton>
          )}
        </div>
      </div>
      <Portrait of={{ display_name: "", portrait: "peeps-13" }} size="fill" shape="bare" />
    </div>
  );
}

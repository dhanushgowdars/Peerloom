import { useLinks } from "../../app/space";
import { EmptyState, LinkButton, PageHead } from "../../ui";

export default function Missing() {
  const links = useLinks();
  return (
    <>
      <PageHead title="There is no page here" />
      <EmptyState
        title="The address may be cut off"
        action={<LinkButton href={links.home}>Go to Home</LinkButton>}
      >
        Check the link, or start from Home.
      </EmptyState>
    </>
  );
}

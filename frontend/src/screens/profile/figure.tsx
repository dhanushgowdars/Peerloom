import { Portrait } from "../../ui";
import "./parts.css";

/** Someone without a drawing also stands here as a person, with their initials as the face. */
export const Figure = ({ of }: { of: { display_name: string; portrait?: string | null } }) =>
  of.portrait ? (
    <Portrait of={of} size="fill" shape="bare" />
  ) : (
    <span className="profile-figure">
      <i />
      <Portrait of={of} size="fill" shape="round" />
    </span>
  );

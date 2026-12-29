import { useSpace } from "../../app/space";
import { Old } from "../../old/frame";
import { ProfilePage } from "../../old/profile";

export default function Profile() {
  const space = useSpace();
  return (
    <Old>
      <ProfilePage space={space} />
    </Old>
  );
}

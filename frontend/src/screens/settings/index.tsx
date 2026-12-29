import { useMe, useSession } from "../../app/session";
import { AccountPage } from "../../old/account";
import { Old } from "../../old/frame";

export default function Settings() {
  const { user } = useMe();
  const { enter, forget } = useSession();
  return (
    <Old>
      <AccountPage user={user} enter={enter} leave={forget} />
    </Old>
  );
}

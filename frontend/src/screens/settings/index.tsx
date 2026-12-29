// #/settings/<part>. On a phone, #/settings alone is the list of parts.
import type { ReactNode } from "react";
import { linksFor, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { Icon, type IconName, Notice, Portrait, usePhone } from "../../ui";
import { Account, Devices, Password } from "./account";
import { Blocked } from "./blocked";
import { Delete } from "./delete";
import { Privacy } from "./privacy";
import { Visit } from "./visit";
import "./settings.css";

type Part = { icon: IconName; title: string; says: string; page: ReactNode };
const links = linksFor(null);

export default function Settings() {
  const { user, guest } = useMe();
  const { arg } = useRoute();
  const phone = usePhone();
  const own = !guest && !user.is_sample;

  const privacy: Record<string, Part> = {
    privacy: {
      icon: "eye",
      title: "Privacy and discovery",
      says: "Who can see what about you",
      page: <Privacy />,
    },
    blocked: {
      icon: "block",
      title: "Blocked people",
      says: "Unblock someone",
      page: <Blocked />,
    },
  };
  const parts: Record<string, Part> = own
    ? {
        account: {
          icon: "person",
          title: "Account",
          says: "Name, time zone and email",
          page: <Account />,
        },
        password: {
          icon: "key",
          title: "Password",
          says: "Choose a new one",
          page: <Password />,
        },
        devices: {
          icon: "out",
          title: "Other browsers",
          says: "Sign out everywhere else",
          page: <Devices />,
        },
        ...privacy,
        delete: {
          icon: "trash",
          title: "Delete account",
          says: "See first what would happen",
          page: <Delete />,
        },
      }
    : {
        visit: {
          icon: "gift",
          title: guest ? "Your visit" : "Sample account",
          says: guest ? "Start again, or be someone else" : "What you can change here",
          page: <Visit />,
        },
        ...(guest ? privacy : {}),
      };

  const first = Object.keys(parts)[0]!;
  const now = arg && parts[arg] ? arg : phone && !arg ? null : first;
  const shown = now ? parts[now] : undefined;
  return (
    <div className="settings">
      {phone && shown ? (
        <a className="settings-back" href={links.settings()}>
          <Icon name="back" /> Settings
        </a>
      ) : (
        <div className="settings-side">
          <header>
            <Portrait of={user} size="l" />
            <div>
              {shown ? <p className="settings-title">Settings</p> : <h1>Settings</h1>}
              <p>{user.display_name}</p>
            </div>
          </header>
          <nav aria-label="Settings">
            <ul>
              {Object.entries(parts).map(([part, { icon, title, says }]) => (
                <li key={part}>
                  <a href={links.settings(part)} aria-current={part === now ? "page" : undefined}>
                    <Icon name={icon} />
                    <span>
                      <b>{title}</b>
                      <small>{says}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      )}
      {shown && (
        <div className="settings-part" key={now}>
          <h1>{shown.title}</h1>
          {arg && !parts[arg] && (
            <Notice>
              {!own
                ? "That setting is for people with an account of their own."
                : "There is no such setting, so this is the first one."}
            </Notice>
          )}
          {shown.page}
        </div>
      )}
    </div>
  );
}

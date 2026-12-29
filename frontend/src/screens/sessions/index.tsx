import { setQuery, useRoute } from "../../app/routes";
import { useSpace, useSpaces } from "../../app/space";
import { Old } from "../../old/frame";
import { RequestsPage } from "../../old/requests";
import { SessionsPage } from "../../old/sessions";
import { Tabs } from "../../ui";

export default function Sessions() {
  const space = useSpace();
  const { waiting } = useSpaces();
  const { query } = useRoute();
  return (
    <Tabs
      label="Sessions and requests"
      value={query.get("show") === "requests" ? "requests" : "sessions"}
      onChange={(show) => setQuery({ show: show === "requests" ? show : null })}
      tabs={[
        {
          value: "sessions",
          label: "Booked",
          content: (
            <Old>
              <SessionsPage space={space} />
            </Old>
          ),
        },
        {
          value: "requests",
          label: "Requests",
          number: waiting.data?.to_answer,
          content: (
            <Old>
              <RequestsPage space={space} />
            </Old>
          ),
        },
      ]}
    />
  );
}

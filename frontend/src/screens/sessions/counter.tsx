import { useId, useState } from "react";
import type { About } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useSpace } from "../../app/space";
import { firstName } from "../../lib/names";
import type { Ref, Request } from "../../types";
import { Button, Dialog, Refused, say, Skeleton, TextArea } from "../../ui";
import { BothTimes } from "../ask/both";
import { TimePicker, type View } from "../ask/picker";
import { useTimes } from "../ask/shared";
import { after, startsIn } from "../ask/times";

/** Answer a request with another time. The first request is then closed. */
export function Counter(props: {
  request: Request;
  other: Ref & { about?: About | null };
  open: boolean;
  onClose: () => void;
}) {
  const name = firstName(props.other.display_name);
  return (
    <Dialog
      size="l"
      open={props.open}
      onClose={props.onClose}
      title={`Suggest another time to ${name}`}
    >
      {props.open && <Inside {...props} name={name} />}
    </Dialog>
  );
}

function Inside(props: {
  request: Request;
  other: Ref & { about?: About | null };
  name: string;
  onClose: () => void;
}) {
  const { request, other, name } = props;
  const space = useSpace();
  const id = useId();
  const theirZone = other.about?.time_zone;
  const { zone, shared, mine, plans, waiting } = useTimes(other, request.skill.id, theirZone);
  const asked = new Date(request.starts_at);
  const long = (+new Date(request.ends_at) - +asked) / 60_000;
  const [at, setAt] = useState<Date>();
  const [minutes, setMinutes] = useState(long);
  const [view, setView] = useState<View>("month");
  const { busy, error, run } = useAction();
  if (waiting) return <Skeleton shape="panel" times={1} />;
  const first = startsIn(shared, minutes, plans, after(new Date(), 60)).find(
    (one) => +one !== +asked,
  );
  const value = at ?? first ?? after(asked, 24 * 60);
  async function send(message: string) {
    const done = await run(() =>
      post(`${space.api}/requests/${request.id}/counter`, {
        starts_at: value.toISOString(),
        minutes,
        message: message.trim() || null,
      }),
    );
    if (done) say(`Another time suggested to ${name}.`);
  }
  return (
    <form
      className="counter"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void send(String(new FormData(event.currentTarget).get("message") ?? ""));
      }}
    >
      <TimePicker
        name={name}
        zone={zone}
        shared={shared}
        mine={mine}
        plans={plans}
        value={value}
        minutes={minutes}
        onChange={setAt}
        onMinutes={(next) => {
          setAt(value);
          setMinutes(next);
        }}
        view={view}
        onView={setView}
      />
      <TextArea
        id={id}
        name="message"
        label={`Message to ${name}`}
        hint={`Only ${name} can read it.`}
        optional
        rows={2}
        maxLength={280}
      />
      <Refused error={error} />
      <div className="counter-end">
        <BothTimes
          from={value}
          to={after(value, minutes)}
          zone={zone}
          other={{ name, zone: theirZone }}
        />
        <Button type="submit" busy={busy}>
          Suggest this time
        </Button>
      </div>
    </form>
  );
}

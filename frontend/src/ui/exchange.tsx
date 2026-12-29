import type { ReactNode } from "react";
import { firstName } from "../lib/names";
import { Icon } from "./icon";
import { Portrait, type Who } from "./portrait";
import "./exchange.css";

/**
 * The picture at the centre of Peerloom: what goes from whom to whom. The other person is on the
 * left and you are on the right. Cobalt comes to you, ink goes from you. `together` is a skill
 * that both learn, so it has no direction and nobody teaches.
 */
export function Exchange(props: {
  other: Who;
  me: Who;
  /** Write "You" where the page speaks to the person. */
  myName?: string;
  learns?: string;
  gives?: string;
  together?: string;
  big?: boolean;
}) {
  const { other, me, learns, gives, together } = props;
  const name = firstName(other.display_name);
  return (
    <div className={props.big ? "ui-exchange is-big" : "ui-exchange"}>
      <figure>
        <Portrait of={other} size="xl" />
        <figcaption>{name}</figcaption>
      </figure>
      <div className="ui-lines">
        {together && (
          <Line kind="both" says={`You and ${name} both learn`}>
            <Icon name="together" size={18} /> {together}
          </Line>
        )}
        {learns && (
          <Line kind="right" says={`From ${name} to you:`}>
            {learns}
          </Line>
        )}
        {gives && (
          <Line kind="left" says={`From you to ${name}:`}>
            {gives}
          </Line>
        )}
      </div>
      <figure>
        <Portrait of={me} size="xl" />
        <figcaption>{props.myName ?? firstName(me.display_name)}</figcaption>
      </figure>
    </div>
  );
}

const Line = (props: { kind: string; says: string; children: ReactNode }) => (
  <p className={`is-${props.kind}`}>
    <span className="unseen">{props.says} </span>
    <b>{props.children}</b>
  </p>
);

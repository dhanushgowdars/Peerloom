import { PublicFoot, PublicHead } from "./landing";

const ORDER: [string, number, string][] = [
  ["It serves a goal you have", 35, "The most, because it is what you are working towards"],
  ["They are the right distance ahead", 25, "One or two levels is best. Three is a little less."],
  ["You have time in common", 25, "Two hours a week is enough for the full amount"],
  ["You can teach them something", 15, "The least, because a swap is always optional"],
];

/** The rules and the measurements, with the cases where they do less well. */
export function HowPage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="public">
      <PublicHead signedIn={signedIn} />
      <main className="how" tabIndex={-1}>
        <h1>How suggestions work</h1>
        <p className="lead">
          Peerloom uses a short list of written rules. The same facts always give the same order,
          and every reason you see is checked against what people entered.
        </p>

        <h2>Who can be suggested</h2>
        <p>
          Someone in the same space, who takes requests for the skill, says that they are at least
          one level above you, and has room in their week. If nobody fits, you may see someone who
          teaches a related skill. That is always labelled.
        </p>

        <h2>Who comes first</h2>
        <p>These four things decide the order. Their shares are judgements, not measurements.</p>
        <table className="plain-table">
          <thead>
            <tr>
              <th scope="col">What counts</th>
              <th scope="col">Share of 100</th>
              <th scope="col">Why</th>
            </tr>
          </thead>
          <tbody>
            {ORDER.map(([what, share, why]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td>
                  <span className="share">
                    <i style={{ width: `${share * 2}px` }} />
                    {share}
                  </span>
                </td>
                <td>{why}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Then people who are already teaching this week move down, so that the same few are not
          always asked first. The share of each person is never shown, because it says nothing about
          them.
        </p>

        <h2>What we measured</h2>
        <p>
          We ran the rules on hundreds of computer-made clubs, against a simple method that puts the
          most matching skills first. The tenth of helpers who are asked most often received fewer
          first suggestions:
        </p>
        <table className="plain-table">
          <thead>
            <tr>
              <th scope="col">People in the club</th>
              <th scope="col">Fewer first suggestions to the busiest helpers</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">30</th>
              <td>17.5%</td>
            </tr>
            <tr>
              <th scope="row">60</th>
              <td>27.0%</td>
            </tr>
            <tr>
              <th scope="row">120</th>
              <td>32.0%</td>
            </tr>
          </tbody>
        </table>

        <h2>Where it does less well</h2>
        <ul className="ticks">
          <li>
            When the most wanted skills are the least taught, the improvement is only 8% to 12%.
          </li>
          <li>Always asking the least busy person spreads the work better than our rules do.</li>
          <li>It rarely helps more people to find someone. It changes who is asked first.</li>
        </ul>

        <h2>What this does not show</h2>
        <p>
          The clubs were generated, so the results say nothing about real people. We have not
          measured whether anyone learns more with Peerloom. Levels are what people say about
          themselves.
        </p>
      </main>
      <PublicFoot />
    </div>
  );
}

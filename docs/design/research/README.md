# Design research

Done on 28 December 2026, before any page was designed.

## The people and the moment

Someone in a class, club or cohort wants to learn one thing, and suspects that somebody nearby already knows it. They often look on a phone, between other things. They have two doubts: *who*, and *would it be odd to ask*. A reason that is true, such as "you are both free on Tuesday, and Ben wants the SQL that you teach", answers both.

What makes Peerloom different is that **every suggestion can be explained and checked**. The design has to show that, not decorate around it.

## References

Our network rules block many product sites, so some references are from written descriptions. That is marked.

| Reference | Seen how | What we take | What we leave |
| --- | --- | --- | --- |
| [Shivam Mer's portfolio](https://www.shivammer.me/) | Rendered | One narrow idea followed everywhere, and care in tiny states | Its dark theme, serif italics, dock and artwork |
| [Linear](https://linear.app/) | Rendered | The landing page shows the working product, not a picture of an idea. A calm side navigation. | Density for daily experts, and arrows on every link |
| [How to read a weaving draft](https://www.gistyarn.com/blogs/how-to-weave/how-to-read-a-weaving-draft) and [Handwoven's guide](https://handwovenmagazine.com/learn-to-read-a-simple-multi-shaft-draft/) | Read | Weavers plan cloth on a grid where two sets of threads cross. We have two sets as well: what people teach, and what people want. | Craft texture and fake fabric |
| [Comparisons of When2meet and similar tools](https://wbcomdesigns.com/best-when2meet-alternatives/) | Read, some by competitors | Dragging is quick with a mouse and hard on a phone, and time zones cause mistakes. So a phone gets two taps, and every time names its zone. | A public view of everybody's week |
| [A student study of a skill exchange](https://hci.stanford.edu/courses/cs194h/2017/wi/projects/SkillSwap/assign/FinalReport.pdf) | Read | People were confused by a confirmation window after a simple action. Small successes get a short message, and only permanent actions get a question. | |
| [21st.dev](https://21st.dev/) and [React Bits](https://reactbits.dev/) | Rendered | Nothing. See below. | Moving backgrounds, and effects that say nothing about learning |

## Overused ideas that we refuse

Warm cream with a serif headline. Purple gradients. Rows of three identical rounded cards. A big number with a small label. Small capitals above every heading. Blurred glass. Initials in coloured circles. A percentage for how well two people fit.

## Tools

Read from their official repositories, outside this project. None is installed in it, and none is needed to build, run or test it.

| Tool | Version read | Used for |
| --- | --- | --- |
| Anthropic Frontend Design | The plugin already in the session | Direction, and avoiding generic looks |
| [Impeccable](https://github.com/pbakaus/impeccable), Apache 2.0 | `5b8a57f`, 4.13.22 | Its quality floor, product guidance and critique rubric |
| [Emil Kowalski's skills](https://github.com/emilkowalski/skills), MIT | `3ee2f06` | When to animate, curves, durations, press and dialog behaviour |
| [Taste Skill](https://github.com/Leonxlnx/taste-skill), MIT | `033b4aa`, 2.6 | Second opinion on working screens |
| Playwright and axe | Project tests | Real screenshots, journeys and accessibility |

**Not run.** Impeccable's commands need a compiled program that is downloaded at first use, and its random choice of directions needs a blocked site. Taste Skill registers a command that runs at the end of every turn. Neither can be reviewed properly here, so both were used as written guidance only.

**Component libraries.** No component from 21st.dev or React Bits is used. The parts that matter, the loom, threads, graph and week, do not exist there. The rest is plain HTML controls.

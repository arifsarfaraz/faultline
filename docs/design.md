# Faultline: design

## The job

A manufacturer buys parts from sites that sit on faults, typhoon tracks and flood plains.
When something happens, three questions matter, in this order:

1. Which of our sites did it touch, and how badly?
2. What will that cost, and when does it start to hurt?
3. What do we do, and who is doing it?

Faultline answers them from live hazard feeds, a model of the supply network and a shared log.
The company in it is made up. The events are real.

## From an earthquake to a dollar figure

| Step | How | Trust it because |
| --- | --- | --- |
| Hazard | USGS earthquakes of M4.5 and more, 7 days. GDACS cyclones, floods and volcanoes with their outlines | Both are public feeds of record. If one fails, its last good data stays, and the page says what could be missing instead of calling it clear |
| Shaking at a site | Allen, Wald and Worden (2012), hypocentral form, with its published spread. M5.0 to 7.9 within 300 km, no figure outside that | Equal to the OpenQuake reference tables, compared once outside this repository. Against 16 pairs of site and ShakeMap: median error 0.4 of an intensity unit, never more than 1 |
| Days down | The site's rebuild time × a share for that intensity, one standard deviation either way, in whole days | A judgement, and shown as one. Against 27 documented factory stops, 21 agree with the range, and the likely figure is typically 2.3 times off |
| Lost profit | A linear programme over parts, stock and capacity | Same answers as HiGHS on 5,000 random networks |
| What the site says | Entered by whoever calls. It replaces the estimate everywhere | It is the only real measurement |

The likely figure is a reason to pick up the phone, so the app is built around that call.

The shares are 2% of the rebuild time at intensity V, 10% at VI, 35% at VII, 70% at VIII and all of it from IX.
Between two of them the share is read off a straight line.

Real weeks are messier than one event and one site, so there are rules for that:

- **Several events, one site.** Only the event that keeps it down longest is priced.
- **Aftershocks.** Once a site has answered, or its incident is closed, weaker events from before that moment count as dealt with. A stronger one, or a later one, asks again.
- **Nobody asked.** When even the longest estimate has run out, the site is marked "it should be back by now". It leaves the total, and stays on the list until someone calls.
- **Several sites, one event.** They are priced together, because two sites that make the same part cannot cover for each other when both are down.

## The model

It follows the time-to-recover model of Simchi-Levi and others (2015), which was built with Ford.
Sites come back on different days here, so time is cut into stages at every return.

Quantities are in *weeks of normal use* of each item.
A cell bought by the hundred thousand and a frame bought by the hundred then have the same scale, which keeps the arithmetic accurate.

For product $f$, part $i$, source $j$ (a site making one item) and stage $p$ of length $\tau_p$:

```math
\max \sum_{f,p} m_f\, s_{f,p}
```

```math
\begin{aligned}
s_{f,p} &\le \tau_p && \text{no more is sold than ordered} \\
\textstyle\sum_{q \le p} s_{f,q} &\le S_f + \textstyle\sum_{j \to f} \sum_{q \le p} x_{j,q} && \text{sold from stock and what was built} \\
\textstyle\sum_{q \le p} \sum_{k} a_{ik}\, y_{k,q} &\le S_i + \textstyle\sum_{j \to i} \sum_{q \le p} x_{j,q} && \text{used from stock and what was made} \\
x_{j,p} &\le r_j\, \tau_p && \text{each source has a limit} \\
\textstyle\sum_{j \in \text{plant}} w_j\, x_{j,p} &\le \tau_p && \text{products share the assembly line}
\end{aligned}
```

$s$ is sales, $x$ output, $y_k$ the total output of item $k$, $S$ stock, $m$ weekly profit, and $a_{ik}$ the share of part $i$ that normally goes into $k$.
A source has no variable while its site is down.
Lost profit is the profit of a normal period minus the optimum.

Four more answers come from the same programme:

- **Days covered**: the length of the last stage becomes a variable and is maximised, with every order met.
- **The cost of waiting**: sales are fixed at normal until a given day, and only what follows can be planned.
- **Decide by**: the last day on which that adds no more than half a percent of what waiting would cost. The loss is a convex function of the day, so halving finds it.
- **What helps most**: the stock rows' shadow prices say which parts are worth trying, so a handful of changes is solved instead of all of them.

### Why the solver is my own

The programme has to run in the browser, for sliders that answer while they move, and on the server, so that no figure in the log comes from a browser.
A two-phase simplex of under 350 lines does both, with nothing to download.
Every answer is checked against its own dual before it is returned.
If the two disagree, that is an error and never a number on screen.

## What is left out

- Goods in transit. Stock lasts longer with them.
- Where stock lies. All stock of a part counts as one.
- Repairs, faster freight, penalties, and customers who do not come back.
- Closed ports and roads, and power cuts.
- A figure for storms and floods. The feeds show where wind or water was, or is forecast to go, and not the damage. So a touched site is marked "ask the site".
- The time between events. Sites hit on different days count as if they stopped on the same day.
- Deep earthquakes, where one plate dives under another, are treated like shallow ones. The equation was made for the shallow kind.
- Wildfires and droughts. Their records give no outline that can be tied to a site.

The plan is the best possible one, so the loss is the smallest possible for that many days down.

## Data

| Table | Holds | Who can write |
| --- | --- | --- |
| `Site`, `Item`, `BomLine`, `SiteItem` | The network | Server |
| `HazardEvent`, `FeedStatus` | Current events, and how each feed is doing | Server |
| `Profile` | The name an account goes by. Its account id cannot be read by browsers | Server |
| `Incident`, `IncidentEntry` | One site hit by one event, and every step taken | Server |
| `Scenario` | Saved what-ifs | Its author, by row policy |

Two patterns on purpose.
An incident is shared evidence, so the server works out its numbers and stamps who and when.
A saved what-if is private work, so its author writes it directly and a row policy in the data API enforces that it is theirs.

## Server functions

| Function | Does | What could go wrong, and what happens |
| --- | --- | --- |
| `refresh` | Loads the sample network, and reads a feed when its last check is over 10 minutes old | *Fifty people open the app at once*: a lease lets one caller fetch. *A feed is down, or sends nothing readable*: the old events stay, and it is tried again after 2 minutes. *A great earthquake brings thousands of aftershocks*: the strongest 900 are kept, and the header says so |
| `openIncident` | Works out the exposure from stored data, writes the incident and its first entry in one transaction | *Two people click at once*: a unique key lets one through and hands the other the same incident |
| `updateIncident` | Checks the step, moves the incident on and adds an entry, both or neither | *Someone else was faster*: the version does not match, nothing is written, and the person is told. *The answer got lost and the request is repeated*: its id is known, so it is not done twice |
| `setMyName` | Sets the name shown in the log | |

Fabric Apps has no scheduler, so visits drive the refresh.

### When a connection does not open

At times a connection to the workspace's address never opens, and the call fails only after 21 seconds.
It comes in spells. On 23 December 2026 it failed 7 of 191 calls and held up one more, and an hour later none of 400 connections had it.

Every call is safe to repeat.
So one without an answer after 2.5 seconds is sent again, and the first success counts (`packages/frontend/src/backend/hedged.ts`).
Refreshing the feeds takes longer and gets ten.
Of the 8 calls above, a second one was answered in under a second 7 times.
Openings that took over ten seconds went from 4 of 24 to 1 of 84, and that one waited for the development server's own sign-in.

All of this was measured with the development server on one network.
It shows how to get through the fault, not how often others will meet it.

## The chart

Drawn by hand on a canvas, with marks in SVG above it, so there is no map service, no key and no tile request that tells a third party what you are looking at.
Coastlines are Natural Earth, 1:50 million, packed into 58 KB.
There are no borders: the subject is distance to a hazard.

Two colours carry meaning and are used for nothing else.
Blue is covered by stock, magenta is money at risk.

## Repeating the checks

| Check | Where |
| --- | --- |
| Solver against HiGHS, conservation of parts, limits, monotonicity | `packages/shared/test/disruption.spec.ts`, `simplex.spec.ts` |
| Intensity against values worked by hand and 16 ShakeMap readings, feeds with damaged records, the 27 factory stops | `packages/shared/test/hazards.spec.ts` |
| Every step an incident can take | `packages/shared/test/incidents.spec.ts` |
| Damaged, empty and oversized feeds on the server | `packages/functions/test/feeds.spec.ts` |
| Which events count, aftershocks, overdue sites | `packages/frontend/src/model/situation.spec.ts` |
| A call that hangs, and one that is answered twice | `packages/frontend/src/backend/hedged.spec.ts` |
| The screens, used the way a person would | `packages/frontend/src/views/*/*.spec.tsx`, `src/app/pages.spec.tsx` |

The everyday run compares a few hundred random networks. Set `FAULTLINE_CASES=5000` for the full size.

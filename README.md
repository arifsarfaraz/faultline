# Faultline

**An earthquake hits. Which of your suppliers did it touch, what will it cost, and who is on the phone?**

Faultline is a supply-chain disruption control tower that runs as a [Microsoft Fabric App](https://learn.microsoft.com/fabric/apps/overview).
It reads live earthquakes, storms, floods and volcanoes, works out which sites of a supply network they touch, follows the missing parts through to the finished products, and puts a dollar figure on it.
Then it helps people act: call the site, enter what they say, and keep a record nobody can rewrite.

**[Open the demo](https://arifsarfaraz.github.io/faultline/)**, no sign-in needed. Start with "Replay Kumamoto, 2016".

![A tour: an earthquake is replayed, the site answers, a stronger one is tried out, and preparing for it brings the loss down](docs/images/tour.webp)

The events are real. The e-bike maker and its 28 sites are made up, and labelled so in the app.

## What it does

| | |
| --- | --- |
| **Now** | Live events on a sea chart, the sites they touch, the profit at risk, how long stock lasts and the last day to decide. Nine real earthquakes and typhoons can be replayed against today's network and handled as drills |
| **What if** | Click to place an earthquake or stop a site. Add stock, another maker or a faster recovery and see the loss move while you drag |
| **Weak points** | Every site, stopped once. The three suppliers that would hurt most get 5% of the spend, which is why ranking suppliers by spend misses them |
| **Log** | Who handled what, what the site answered, how the estimate held up |
| **Method** | Every formula and judgement, and the estimate set against 27 real factory stops |

![An earthquake under the only chip maker: what it costs, until when stock lasts, and the last day to decide](docs/images/now.png)

| Trying out an earthquake, and another maker for the part that runs out | The same chart by night |
| --- | --- |
| ![What if](docs/images/what-if.png) | ![Night chart](docs/images/night.png) |

## Try it

The [demo](https://arifsarfaraz.github.io/faultline/) is the same app on an in-memory backend, with the live feeds read by your browser.
To run it yourself:

```sh
npm install
npm run demo     # http://localhost:5199, no Fabric needed
```

## How it works

```mermaid
flowchart LR
  feeds["Public feeds<br/>USGS earthquakes<br/>GDACS storms, floods, volcanoes"]
  subgraph fabric["Fabric App, in your own workspace"]
    functions["Server functions<br/>refresh, openIncident, updateIncident"]
    sql[("SQL database")]
    api["Data API<br/>row and field policies"]
    functions <--> sql --> api
  end
  browser["React app<br/>in the browser"]
  feeds --> functions
  api -- "everything it shows" --> browser
  browser -- "every change to an incident,<br/>signed in with Entra ID" --> functions
```

| Decision | Why |
| --- | --- |
| The hazard and optimisation model is one package, used by the browser and the server | Sliders answer while you drag them, and a recorded figure cannot be made up by a client |
| A linear programme, not a risk score | It says how much, until when, and which change helps most. Its answers equal those of [HiGHS](https://highs.dev) on 5,000 random networks |
| Incidents are written only by server functions | Numbers, person and time come from the server, in one transaction with the log entry |
| Saved what-ifs are written by the browser | They are private work. A row policy in the database keeps them so |
| Every request can be repeated | A lost answer never opens a second incident or adds a second entry. So a call that hangs is simply sent again, and the first answer counts |
| Unknown is a valid answer | Beyond the reach of the equation, or for a flood, the app says "ask the site" and shows no number |

The [design note](docs/design.md) has the formulas, the assumptions and what is left out.

## Working on it

```
packages/shared      hazards, network, optimisation model, incident rules
packages/functions   Fabric User Data Functions, T-SQL
packages/data        tables and who may read or write them
packages/frontend    React 19, canvas chart, no component library
```

```sh
npm run dev           # signed in against your own deployed backend
npm test
npm run typecheck && npm run build && npm run lint
npm run deploy        # needs a workspace on a Fabric capacity
npm run build:demo    # static files for any web server
npm run publish:demo  # the same files, on GitHub Pages
```

## Limits

Goods in transit, port closures, freight and penalties are not in the model.
A loss is the smallest one possible for that many days down, and the likely number of days is typically 2.3 times too long or too short until the site answers.
Do not run a real company on it without your own rebuild times.

## Sources

- Simchi-Levi and others (2015), [Identifying Risks and Mitigating Disruptions in the Automotive Supply Chain](http://hdl.handle.net/1721.1/101782), *Interfaces* 45(5)
- Allen, Wald and Worden (2012), [Intensity attenuation for active crustal regions](https://doi.org/10.1007/s10950-012-9278-7), *Journal of Seismology* 16
- Earthquakes: [U.S. Geological Survey](https://earthquake.usgs.gov)
- Storms, floods and volcanoes: [Global Disaster Alert and Coordination System, GDACS](https://www.gdacs.org)
- Coastlines: [Natural Earth](https://www.naturalearthdata.com)

Built on Microsoft's Rayfin app template. [MIT licence](LICENSE).

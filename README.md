# Canopy Plan

Canopy Plan helps organizers of outdoor markets move vendors to covered bays when rain takes part of the venue out of use. Compare reopening options, see who needs an update, and send each vendor an arrival slip they can open or print.

## Run locally

With Node.js 22.12 or newer, run these commands from this directory. The project has no package dependencies.

```sh
node tools/serve.mjs
node --test
node tools/build.mjs
node tools/serve.mjs 4175 --dist
```

Open `http://127.0.0.1:4173/` for development or `http://127.0.0.1:4175/` for the production preview. The production build is written to `dist/`. After the production page has loaded online and prepared its files, the same browser can reopen it offline.

## Try a rain plan

1. Start with the fictional **Saturday Makers Market** at Harbor Junction. All eight vendors have a bay.
2. Select **Try rain closure**. Three bays close and four vendors move. Seven vendors fit. The bakery waits because both remaining powered bays are assigned.
3. Select **Compare options**. Reopening **A1** or **B2** places all eight vendors. Reopening **A4** alone leaves the bakery waiting. Apply A1 and use **Undo** to return to the rain scenario.
4. Select **Slip** next to Coffee Counter. Add an arrival note and preview the mobile page for the new bay. That link carries a single vendor's instructions. **Share plan** sends the whole snapshot to the event crew, and **Export move sheet** downloads the CSV.
5. Under **Edit event → Vendors**, import your own roster with the CSV template. Only the `Vendor` column is required. Optional bay labels and zone names refer to the existing layout. Set yes/no values for power, step-free access, and priority, and use `Standard` or `Wide` for footprint.

## How matching works

The planner filters out closed bays and checks power, step-free access, and footprint requirements. It uses minimum-cost maximum flow to maximize the number of vendors placed, then the number of priority vendors placed, then existing assignments kept, then preferred zones matched. All placement decisions are computed in the browser. Recovery compares every possible single reopening and ranks selected two-bay combinations when a single reopening cannot restore every placement. On large layouts, bays with identical capabilities may share a representative in pair comparisons. The map represents the bay attributes you enter. Use actual venue availability when choosing a reopening.

A draft stays in the current browser. Whole-plan links carry a compressed snapshot in the URL fragment, including vendor names. Arrival slips include a single vendor's assignment, destination details, an optional note, and the time the snapshot was created. People can also exchange a JSON plan file. Opening a snapshot leaves the existing local draft intact. The app supports up to eight zones, 80 vendors, and 80 bays.

## AWS Amplify

The Gen 3 configuration deploys the static build with no backend or environment secrets required. After deployment, `node tools/verify-live.mjs <site-url>` checks anonymous access, asset media types and that the served bytes match the local build. [See Amplify setup and deployment.](docs/aws.md)

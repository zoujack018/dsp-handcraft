# Dyson Sphere Program Metadata and achievements

How to earn Metadata, check achievement eligibility, unlock power and matrix production achievements, and plan for Dark Fog and timed runs.

Web page: https://dspbp.com/en/tips/achievements/

## Metadata and achievements

### What disables achievements?

When it becomes a Sandbox Mode save: you chose Sandbox when creating it, you clicked “Continue in Sandbox Mode” after the mecha was destroyed, or you ticked “Activate Sandbox Tools” when loading. There is no way back.

When you did not build the save yourself: playing someone else’s save, switching accounts, or copying a save between platforms.

When the save has recorded an “abnormality”. It mostly comes from mods that change data, edited blueprints (for example a miner speed above the limit) or console commands. Once written into the save it does not go away. Load an earlier save.

Very old saves (created before September 2021) and saves where you clicked “Remove all achievement data” have achievement detection turned off. Click “Enable detection” in the achievement panel to turn it back on.

### Does using Metadata block achievements?

Key number: 7

Only 7 achievements are blocked, namely One giant leap for mankind!, Mission accomplished, x0.5 Resource (or less) completion, Didn’t break a sweat!, Mission impossible!, Strangle in the Cradle and Won’t Lie Low.

These count as using Metadata: buying a tech with Metadata, and extracting matrices or Dark Fog materials from Metadata. Only this one save is affected.

These do not count: changing Aggressiveness or buying a Truce at the Dark Fog Communicator, and reviving the mecha with Metadata.

### How is Metadata earned?

From the average matrix output per minute over the last hour, times the cluster’s Metadata multiplier.

Several saves on the same cluster address only count the best one.

Metadata made in a cluster can only rebuild Icarus in that game. Start a new game on another cluster address to spend it on techs or turn it into matrices.

Saves that used sandbox mode make no Metadata.

### Does changing Aggressiveness affect achievements?

Metadata spent at the Communicator does not count as using Metadata, so it does not block achievements.

But 6 achievements need Valid Difficulty of at least 1: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. If lowering Aggressiveness puts difficulty below 1, you cannot get them.

### How is the Metadata multiplier set?

Key number: 400% ~ 40%

From the resource multiplier:

- 0.1x: Metadata multiplier 400%
- 0.5x: Metadata multiplier 200%
- 1x: Metadata multiplier 100%
- 2x: Metadata multiplier 80%
- Infinite: Metadata multiplier 40%

With Dark Fog on, difficulty adds more, and maximum difficulty adds another 100%.

A save keeps the lowest multiplier it ever had. Lowering aggression with the Dark Fog Communicator lowers it for good.

### Why does achievement progress vanish when I load a save?

Loading a save clears some unfinished progress bars before the game reads the saved totals. Solar Sails launched, Universe Matrices uploaded and energy consumed all carry over in that save. You cannot combine totals from separate saves.

Some need things to happen “at the same time”: 20 veins buried at once, 100 Ray Receivers at 85% efficiency or higher at once (raise “Ray Transmission Efficiency” first), 40 Laser Turrets firing at one target at once.

The achievement itself is stored on your account and syncs to Steam once earned. It does not follow the save.

### How many Wind Turbines do I need for “No coal? No problem!”?

Key number: 60 MW

Build 200 Wind Turbines on your starting planet. Its Wind Energy Ratio is 100%, so each turbine supplies up to 300 kW. That gives you exactly 60 MW, even if your factory uses less.

Open the [60 MW wind array in the blueprint generator](https://dspbp.com/en/?s=60r2wind). Wind Turbine is already selected from the Consume tab. Set Wind power ratio to the value on your planet and click Generate blueprint.

Use the Wind Energy Ratio in the planet info to find the minimum count.

- Wind 40%: Turbines 500, Per turbine 120 kW
- Wind 70%: Turbines 286, Per turbine 210 kW
- Wind 80%: Turbines 250, Per turbine 240 kW
- Wind 100%: Turbines 200, Per turbine 300 kW
- Wind 110%: Turbines 182, Per turbine 330 kW
- Wind 130%: Turbines 154, Per turbine 390 kW
- Wind 150%: Turbines 134, Per turbine 450 kW
- Wind 160%: Turbines 125, Per turbine 480 kW

Click a turbine to check Strength. At 80%, each turbine gives you 240 kW and 200 give you only 48 MW. Add 50 more. Wind strength stays constant, so at 0% you need [another planet](https://dspbp.com/en/tips/stars-planets/#wind-by-planet).

Short on space? Research Steel Smelting to [build on water](https://dspbp.com/en/tips/power/#wind-turbine-on-water). Separate grids on the same planet count together. On a mixed grid, Generation Capacity includes other sources that do not count toward the wind target.

### How do I place Solar Panels to reach 180 MW for “Sunbather”?

Key number: 180 MW

Keep the panels together so they get full sun at the same time. The achievement counts the power all Solar Panels on one planet can supply at that moment, across grids and regardless of demand.

Look for a Planet Obliquity close to 0° in the planet info. At a Solar Energy Ratio of 100%, build 20 rows of 25 panels near the equator. Around local noon, all 500 can reach full output together for 180 MW.

Open the [500-panel block in the blueprint generator](https://dspbp.com/en/?s=180r2solar_25x20grid). Solar Panel is already selected from the Consume tab. Keep 20 rows and 25 columns and click Generate blueprint. The displayed 98.3 MW is the daily average. At noon the block can supply 180 MW.

Spread those 500 panels around the equator and some will always be in the dark. On a tidally locked planet, build in the middle of the sunlit side.

Minimum panel counts for 180 MW in full sun.

- Solar 60%: Panels 834, Per panel 216 kW
- Solar 70%: Panels 715, Per panel 252 kW
- Solar 80%: Panels 625, Per panel 288 kW
- Solar 90%: Panels 556, Per panel 324 kW
- Solar 100%: Panels 500, Per panel 360 kW
- Solar 110%: Panels 455, Per panel 396 kW
- Solar 120%: Panels 417, Per panel 432 kW
- Solar 125%: Panels 400, Per panel 450 kW
- Solar 150%: Panels 334, Per panel 540 kW

Between two rows, use the lower ratio to be safe. At 105%, for example, the 500 panels listed for 100% will do.

Still short? Click a few panels around the edges and check Intensity. If the planet has a 100% ratio but a panel reads 80%, wait for the whole block to get full sun. If the planet itself has an 80% ratio, each panel tops out at 288 kW. Set the Solar Energy Ratio to 80% in the generator and use 25 rows of 25 for 625 panels.

### How do I reach 300 MW of discharge for “All systems are go!”?

Key number: 300 MW

Build 6 Energy Exchangers on one planet. With unsprayed Accumulators, each can discharge at 54 MW. Five give you only 270 MW. Six give you 324 MW.

Prepare 6 full Accumulators. If yours are empty, set an exchanger to Charge on a grid with spare power. Load the empties and take out the full ones.

Build the six exchangers away from your factory grid. Put one Accumulator (full) into each by hand, set them all to Discharge and wait a few seconds. This keeps the factory from draining the first ones while you set up the rest.

Actual output on the panel follows demand. All six just need to be ready to discharge at the same time, even on separate grids. There is no need to run 300 MW of machinery.

For continuous power, open the [300 MW discharge array in the blueprint generator](https://dspbp.com/en/?s=300r2exchanger). Energy Exchanger is already selected from the Consume tab. Click Generate blueprint to lay out six exchangers, a Logistics Station and belts. Supply the station with full Accumulators.

On a working grid, check for an exchanger that ran dry. At full output an Accumulator lasts just 10 seconds. Belt full ones in through one port and empties out through another. With 20 empties backed up, the exchanger cannot start the next Accumulator once its stored charge runs out.

To save three exchangers, [spray the full Accumulators](https://dspbp.com/en/tips/spray/#exchanger-proliferator) with Proliferator Mk.III. Once all three exchangers are drawing on sprayed Accumulators, each can supply 108 MW for the same 324 MW total.

### Why are my blue and red matrix achievements still locked at 720 per minute?

Key number: 43,200

Press P to open the [Statistics Panel](https://dspbp.com/en/tips/scale-up/#stats-panel). On the Production tab, select Entire star cluster and 1 hour. Check Production Rate. The 1 minute view can show 720 as soon as you speed up a line.

Blue and red have separate achievements. Each requires 43,200 of that color made across the cluster in the last hour. Matrices used for research still count. Starting from zero, a steady 720 per minute takes about an hour. At 1,440 per minute it takes about half an hour.

The 1 hour view shows the average per minute. Even 43,199 rounds to 720.0, one matrix short. Open the achievement in the game for the exact count. It keeps the highest count since loading the save. If you are just short, check the input and output belts. If both have room, add a few labs to run slightly above 720 per minute.

Click a matrix name to open the Production Calculator with a target of 720 per minute. If the lab count differs, check that you have Matrix Labs selected and Proliferator turned off.

Matrix Labs at full power without Proliferator.

- [Electromagnetic Matrix](https://dspbp.com/en/calc/?s=720blue): Labs 36, Inputs per minute 720 Magnetic Coils and 720 Circuit Boards
- [Energy Matrix](https://dspbp.com/en/calc/?s=720red): Labs 72, Inputs per minute 1,440 Energetic Graphite and 1,440 Hydrogen

Getting only half the red matrices? Check the belts feeding Hydrogen and Energetic Graphite. A Conveyor Belt Mk.II carries 720 items per minute without stacking. Give each material its own Mk.III belt or two Mk.II belts.

### How many labs do the yellow, purple and green achievements take, and how do I find a shortage?

Key number: 720/min

Each color needs 43,200 made in the last hour. You can earn them separately. Pick a color, set your Matrix Labs to Matrix mode and select the recipe. Count each floor as one lab. Connect input and output sorters to the bottom lab.

These counts assume standard Matrix Labs at full power and no Proliferator. Click a matrix name for the full list of inputs in the Production Calculator.

Labs and materials for 720 matrices per minute.

- [Structure Matrix](https://dspbp.com/en/calc/?s=720yellow): Labs 96, Inputs per minute 720 Diamonds and 720 Titanium Crystals
- [Information Matrix](https://dspbp.com/en/calc/?s=720purple): Labs 120, Inputs per minute 1,440 Processors and 720 Particle Broadband
- [Gravity Matrix](https://dspbp.com/en/calc/?s=720green): Labs 144, Inputs per minute 360 Quantum Chips and 360 Graviton Lenses

With Vertical Construction at level 2, try stacks of 6 labs. Build 16 stacks for yellow, 20 for purple or 24 for green.

Click a stopped lab. If it says “Lack of material”, check which slot has too little for one batch. Purple takes 2 Processors, so the lab stops even with 1 left. Follow an empty belt upstream. If items are reaching the lab, check the sorters at the bottom.

For “Product overflow”, check the output sorter on the bottom lab. If the belt is full, send matrices to research labs or a white matrix line. Divert any surplus to empty storage.

For green matrices, 2.5 per minute on a standard lab at full speed means batches. Each batch gives 2 matrices, so one lab makes 5 per minute.

### How do I scale up to the three Universe Matrix belt achievements and earn all five colors along the way?

Key number: 360 / 720 / 1800

Aim for Green Belt first. Without Proliferator on the final step, each white matrix takes one of each color. Make 43,200 white matrices and 43,200 of each color in the same hour to earn seven achievements, one per color plus Yellow Belt and Green Belt for white matrices.

The game counts Universe Matrices made across the cluster in the last hour. Yellow Belt takes 21,600, Green Belt 43,200 and Blue Belt 108,000. You can split production across planets and belts. Click a belt name to open the Production Calculator.

Standard Matrix Labs at full power making white matrices without Proliferator.

- [Yellow Belt](https://dspbp.com/en/calc/?s=360white): White/min 360, Labs 90
- [Green Belt](https://dspbp.com/en/calc/?s=720white): White/min 720, Labs 180
- [Blue Belt](https://dspbp.com/en/calc/?s=1800white): White/min 1800, Labs 450

Start with 90 labs. Supply 360 per minute of each color and 360 Antimatter. Copy the line once for Green Belt and raise all six inputs to 720 per minute each. Add three more lines for Blue Belt and supply 1,800 per minute of each input.

Missing a color? Check whether the labs are using stockpiled matrices. Those do not count as new production. Then check the white matrix recipe. With Proliferator Mk.III on all six inputs and Extra products selected, 720 white matrices take only 576 of each color. To keep that bonus and use 720 of each color per minute, raise white output to 900 per minute and use a Mk.III output belt.

Send white matrices to a separate set of labs researching upgrades such as Vein Utilization. Using matrices for research leaves the production count intact. Divert any surplus to storage to keep the output belt moving.

### Which achievements need difficulty 1.0?

Key number: 6

6 of them: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. All need Dark Fog on.

With every Dark Fog setting at its default, difficulty is exactly 1.0. If you lower any setting when creating the save, these 6 are gone for good.

Lowering Aggressiveness later at the Dark Fog Communicator does the same, and raising it back does not restore them.

“You Started It” needs the Dark Fog to destroy you while Aggressiveness is Passive, and Passive puts difficulty below 1. So it cannot be earned in the same save as the 6 above.

### Which achievements are only checked at the moment of finishing the game?

They are checked once, when you finish researching “Mission Completed !”: Memento!, Mission accomplished, x0.5 Resource (or less) completion, the 25-hour and 10-hour completions, Solar Sail? No thank you!, Environmentalist, Alien Mineral Protection Act, A Penny Saved, Peace & Love and War has Changed.

If the save is in Sandbox Mode, has an abnormality or has detection turned off at that moment, you can never earn them.

Memento!: do not dismantle the Mecha Capsule by hand. Environmentalist: you cannot use a single Foundation. Foundations inside blueprints and filling in a Dark Fog base crater both count.

Solar Sail? No thank you!: no Solar Sail may ever enter orbit, so build the Dyson sphere with rockets only. Alien Mineral Protection Act: neither the mecha nor miners may mine rare veins.

War has Changed: you must never have built a Gauss Turret, Laser Turret, Implosion Cannon, Plasma Turret, Missile Turret, Jammer Tower or SR Plasma Turret. Signal Towers, shields and Battlefield Analysis Bases are fine. Peace & Love: do not destroy Dark Fog buildings. Destroying Dark Fog units is fine.

### How are the timed achievements timed?

They use in-game time. Saving and loading do not reset it, and it does not run while paused.

Within the first hour: One giant leap for mankind! (land on another rocky planet), Strangle in the Cradle (destroy a Dark Fog ground base, then fill in the crater or build a Geothermal Power Station on it), Won’t Lie Low (get the Dark Fog nest in your starting system to attack you).

25-hour and 10-hour completions: the resource multiplier must be 1x or lower. Infinite does not count.

None of these allow Metadata, so you cannot buy techs to speed up.

### How do I get a few of the obscure achievements?

Let there be light!: have 4 artificial stars burning at once. Build one at the south pole and one at the north pole of your home planet (within about 11° of the pole), one on a Glacieon planet, and one on the side of a tidally locked planet that faces away from the star.

Before our time: fly to another star system without warping, and land there, before “Drive Engine” level 4. Even the nearest star is 2 to 3 light-years away and the trip takes dozens of minutes, so bring plenty of fuel.

Where no coal has gone before: from takeoff until landing on another planet, burn only coal in the fuel slot.

Low battery: stay on the ground with energy below 5% for 3 minutes. Space junk: run out of both fuel and energy in space, with no fuel in your inventory either.

I can see my house from here!: without entering flight, stand on top of a building 40 m high.

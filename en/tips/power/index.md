# Dyson Sphere Program power: Tesla Tower range, output, fuel

How far Tesla Towers and Satellite Substations reach, how much each generator makes, how much energy each fuel gives, and how much each building uses.

Web page: https://dspbp.com/en/tips/power/

## Power

### How far do power towers reach?

Key number: 8 / 21 cells

What counts is whether the building's center is within range, not whether its edge touches it. A Tesla Tower powers buildings whose center is up to about 8 cells away, a Satellite Substation about 21 cells (the official figures are 10 m and 26 m). Two Tesla Towers 17 cells apart still connect; at 18 cells they do not (officially 22 m).

A Tesla Tower fits into the 1-cell gap between two assemblers in the same row, from Assembling Machine Mk.I to the Re-composing Assembler.

### Does better fuel give more power?

Key number: 2.16 MW

No. A Thermal Power Plant has a fixed power output; the fuel only decides how long it burns. The energy bonus in the item description applies only to the mecha. Only fuel that has itself been sprayed with proliferator raises the plant's output (Mk.III adds 25%).

### How much power does one Energy Exchanger put out?

Key number: 54 MW

Discharging and charging are both 54 MW per exchanger.

A full Accumulator holds 540 MJ, so when discharging, each exchanger takes in 6 full ones and puts out 6 empty ones per minute.

There is one port on each side, and any port can be in or out. The 45 MW you see online is from an old version.

### Can power buildings work as poles?

Yes, they join the grid by themselves. How far they connect and power:

- Thermal Power Plant: Connect 11.75 m, Power 4.5 m
- Mini Fusion Power Plant: Connect 11.75 m, Power 4.5 m
- Artificial Star: Connect 15 m, Power 5 m
- Energy Exchanger: Connect 15.5 m, Power 7 m
- Wind Turbine: Connect 16.5 m, Power 7.7 m

Solar Panels and Accumulators join the grid too, but do not power other buildings.

### How close can wind turbines be?

Key number: 10.5 m

Two Wind Turbines need at least 10.5 m between centers, about 8.4 cells. Pasting and placing by hand both check it.

Two Geothermal Power Stations need at least 12 m. Other poles and power buildings need at least 3.5 m apart.

Each Wind Turbine makes 300 kW, times the planet's wind energy ratio.

### What do I research to build Wind Turbines on water?

Research “Steel Smelting”. After that, Wind Turbines go straight onto water without Foundation, and so do Holo Beacons. The tech’s description says “Can build Wind Turbine on water”.

Before that, placing one on water gives “Foundation required”, and you have to lay Foundation first.

Steel Smelting comes right after “Automatic Metallurgy” and costs 120 Electromagnetic Matrices, so you can get it early.

The tech tree also has a tech called “Holo Beacon”. It only gives you the Holo Beacon item and does not allow building on water.

No tech lets other buildings go on water (inferred). By the game code, the kind of ocean on the planet also matters; whether it works on sulfuric acid oceans is not checked. All of this is read from the game code, not tested in game.

### How much power does each generator make?

Key number: 72 MW

Full output per building:

- Wind Turbine: Each 0.3 MW
- Solar Panel: Each 0.36 MW
- Thermal Power Plant: Each 2.16 MW
- Mini Fusion Power Plant: Each 15 MW
- Artificial Star: Each 72 MW
- Artificial Star on Strange Annihilation Fuel Rods: Each 144 MW

A Wind Turbine is also multiplied by the planet’s wind power ratio, and a Solar Panel by its Solar Energy Ratio.

Spraying fuel with proliferator adds more, see the [Proliferator group](https://dspbp.com/en/tips/spray/).

A Geothermal Power Station depends on where it sits: 0.1 to 1.3 times on lava, 3 to 6 times on a Dark Fog crater. See the next question.

### Where can a Geothermal Power Station go, and where does it make the most power?

Key number: 1.3x / 6x

Only two places: on the lava of a Lava planet, or on the crater (Core Driller) left when a Dark Fog Planetary Base is destroyed. Anywhere else says “Must be built on lava”.

On lava: 0.1 to 1.3 times its base output. The lower the ground around it, the more; nearby high ground or Foundation lowers it (inferred). Dark Fog buildings nearby also lower it, and right next to one it makes nothing.

On a crater: 3 to 6 times, more for higher-level bases; a level 30 crater gives 6 times. It works on any planet (inferred), one station per crater.

Before you can build on a crater, clear the rest of that base: all its Dark Fog buildings and units. Building on it fills the crater, so the base will not grow back.

While placing, the cursor shows “Geothermal: xx%”. That is the multiplier, so pick the spot with the biggest number. Keep two stations at least 12 m apart.

### How much energy does each fuel give?

Key number: 2.7 MJ

Energy in one of each fuel:

Chemical fuels: 
- Plant Fuel: Energy each 0.5 MJ
- Log: Energy each 1.5 MJ
- Organic Crystal: Energy each 1.8 MJ
- Coal: Energy each 2.7 MJ
- Energy Shard: Energy each 3.6 MJ
- Crude Oil: Energy each 4.05 MJ
- Refined Oil: Energy each 4.5 MJ
- Fire Ice: Energy each 4.8 MJ
- Energetic Graphite: Energy each 6.75 MJ
- Hydrogen, Deuterium: Energy each 9 MJ

Fuel rods: 
- Hydrogen Fuel Rod: Energy each 54 MJ
- Deuteron Fuel Rod: Energy each 600 MJ
- Antimatter Fuel Rod: Energy each 7,200 MJ
- Strange Annihilation Fuel Rod: Energy each 72,000 MJ

One Thermal Power Plant burns per minute: 60 Coal, 36 Refined Oil, about 34 Fire Ice, 18 Hydrogen, 3 Hydrogen Fuel Rods.

A Thermal Power Plant burns all the chemical fuels above (Hydrogen Fuel Rod included). A Mini Fusion Power Plant burns only Deuteron Fuel Rods. An Artificial Star burns only Antimatter and Strange Annihilation Fuel Rods.

### How much power does each building use?

Key number: 12 MW

Power each building uses while working:

Assemblers: 
- Assembling Machine Mk.I: Power 0.27 MW
- Assembling Machine Mk.II: Power 0.54 MW
- Assembling Machine Mk.III: Power 1.08 MW
- Re-composing Assembler: Power 2.7 MW

Smelters: 
- Arc Smelter: Power 0.36 MW
- Plane Smelter: Power 1.44 MW
- Negentropy Smelter: Power 2.88 MW

Chemicals and refining: 
- Chemical Plant: Power 0.72 MW
- Quantum Chemical Plant: Power 2.16 MW
- Oil Refinery: Power 0.96 MW
- Fractionator: Power 0.72 MW

Mining and pumping: 
- Mining Machine: Power 0.42 MW
- Advanced Mining Machine: Power 2.94 MW
- Oil Extractor: Power 0.84 MW
- Water Pump: Power 0.3 MW

Labs and collider: 
- Matrix Lab: Power 0.48 MW
- Self-evolution Lab: Power 1.92 MW
- Miniature Particle Collider: Power 12 MW

The Advanced Mining Machine figure is at 100% mining speed. Idle buildings use much less. Proliferator adds more.

### Luminosity or Solar Energy Ratio: what is the difference?

Key number: 360 kW × %

The Solar Energy Ratio is in the planet info and drives Solar Panels: each makes 360 kW times it. It is higher closer to the star.

A Solar Panel only makes full power facing the star. Tilted away it makes less, facing away nothing. Around a whole planet it averages about 55% of full power.

Luminosity is in the star info and drives the Dyson sphere: power from solar sails, nodes, frames and shells is multiplied by it. High-luminosity stars are good for Dyson spheres.

A Ray Receiver takes power from the Dyson sphere, so it also follows the star’s luminosity.

Luminosity shows for any star you click, no tech needed. Photon Receivers in Dark Fog hives drain a little of the Dyson sphere’s power. A hive without them takes nothing.

### Does an Artificial Star save fuel at low demand?

Yes. Fuel burns by the power actually delivered, not by full output.

### Does a Thermal Power Plant burn fuel when wind and solar are enough?

Key number: shared

Yes. Every generator on the grid runs at the same share of its output. Wind and solar do not go first with thermal only filling the gap.

If the grid uses half of what it can make right now, every generator runs at half: Wind Turbines, Solar Panels and Thermal Power Plants alike.

Example: wind and solar can make 3 MW, one Thermal Power Plant 2.16 MW, and the grid uses about 2.6 MW. The plant runs at half and burns fuel at half its full rate, not zero (inferred from the game code).

Fuel is used by the power actually made, so low output burns slowly. Mini Fusion Power Plants and Artificial Stars work the same way.

While accumulators are not full, spare power charges them first, and the Thermal Power Plant burns more to do it.

To stop it burning, remove it, cut it off the grid, or stop feeding it fuel. We found no setting that puts it last (inferred).

### How much power does an accumulator hold?

Key number: 540 MJ

One full Power Accumulator holds 540 MJ.

You can take a full one off with you, and put it in an Energy Exchanger to charge or discharge.

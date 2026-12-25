# Dyson Sphere Program Dyson sphere: launch rate, Solar Sails

How many an Ejector or Vertical Launching Silo fires per minute, why Solar Sails disappear, how much a Ray Receiver makes, and why the game lags.

Web page: https://dspbp.com/en/tips/dyson/

## Dyson sphere

### How do I build my first Dyson shell?

Research the first level of “Dyson Sphere Stress System” before you start. At the beginning, [nodes can only go on the equator](https://dspbp.com/en/tips/dyson/#node-latitude), all in one line, so you can’t join them into a closed shape for a shell. This research needs Gravity Matrix. After the first level, you can place nodes up to 15° latitude.

Then open the Dyson Sphere panel (press Y by default).

A Dyson sphere comes with one shell layer. First click 1 in “Dyson Shell Layers” to select it. If you don’t, the node, frame and shell tools won’t appear. Then draw in the order below.

- Nodes: Place 3, not in a straight line, each pair no more than 30° apart
- Frames: Click the nodes in turn and close them into a ring
- Dyson Shell: Use the Dyson Shell tool and click inside the ring
- Rockets: Fire Small Carrier Rockets from a Vertical Launching Silo to build the nodes and frames
- Solar Sails: Launch them into a swarm orbit with an ejector

The last two steps can run at the same time. The swarm also comes with one orbit, and you need to select it in the ejector panel. Once rockets have finished a node, it pulls Solar Sails in from orbit by itself and they become the shell.

### What do the Dyson Sphere panel numbers mean?

Press Y by default to open it. The right side first shows the whole Dyson sphere. Select a swarm orbit, a shell layer, or a node, frame or shell, and it shows that one instead.

Always at the top:
- Star luminosity: The multiplier on power. At 1.5, the same sphere makes 50% more power. See [which stars are brightest](https://dspbp.com/en/tips/stars-planets/#star-luminosity).
- Generation Capacity: How much the Dyson sphere and swarm can generate together right now. The power the Dark Fog intercepts is already subtracted.

When nothing is selected:
- Sufficiency: Ray Receivers ask for power. This is the percentage they really get. Below 100% means too many receivers or too small a sphere.
- Requested power: The total all Ray Receivers in this system want.
- Dyson Swarm power generation: Made by the Solar Sails in orbit.
- Dyson Shell power generation: Made by nodes, frames and shells.
- Dark Fog Hives intercepted: What the Dark Fog takes. Hidden when there is none.
- Total Solar Sails: How many sails are in orbit now, including ones being pulled in.
- Nodes in total (planned): How many nodes you have drawn across all layers, including unbuilt ones.
- Life Distribution of Solar Sails: The farther left a bar is, the sooner those sails run out.
- Solar Sail Status Statistics: “Attaching” ones are flying to cover shells. “In orbit” is the rest.

When a shell layer or part is selected:
- Generation Capacity: The power made by the selected layer or part. The power the Dark Fog intercepts is not subtracted here.
- Nodes, Frames, Shells (planned): Only with a shell layer selected: how many are drawn, including unbuilt ones.
- Structure Points: One rocket is 1 point. “Planned” is how many are needed, “Transporting” is rockets on the way, “Constructed” is ones that arrived. Not shown when a shell is selected.
- Cell Point: One sail is 1 point. “Planned” is how many sails are needed to cover the shell, “Attaching” is sails on the way, “Constructed” is ones in place. Not shown when a frame is selected.
- Frame(s) maintained, Shell(s) maintained: Only with a node selected: how many frames and shells are connected to it.

Use the numbers to find what’s missing. If “Structure Points” isn’t full, launch more Small Carrier Rockets. If it is full but “Cell Point” isn’t, click the layer number again to deselect it and check “In orbit”. If “In orbit” is missing or 0, launch more Solar Sails. If there are still sails, then [nodes are pulling them in slowly](https://dspbp.com/en/tips/dyson/#sail-absorb-rate).

### Can I hide the Dyson sphere or swarm?

Yes. The switches are in the Dyson Sphere panel (press Y by default). It only stops drawing them. Power generation is unchanged.

Shell layers and orbits each have their own show switches, split into “In Editor” and “In Game”. “In Game” controls whether you see it normally: looking up from a planet, flying in space and on the star map all count. “In Editor” only covers this panel.

For what you want to hide, use the table below.

- One shell layer or one orbit: Select it and turn off “In Game”
- The whole sphere or swarm: For the sphere, turn off “In Game” on the “All Layers” row. For the swarm, on the “All Orbits” row
- Structures on the far side while editing: Turn on “Hide back structures”
- Rocket models: Turn on “Hide rocket models”. Only the exhaust trails remain

Right-clicking a layer or orbit number in the panel also toggles whether the editor shows it.

### Why do Solar Sails disappear?

A Solar Sail has a lifespan and disappears when it runs out. The lifespan comes from the Solar Sail Life tech, and the current value is in the Solar Sail’s item description.

Once a Dyson sphere node is filled by rockets, it pulls sails from orbit to fill its shell, oldest launched first. After 4 minutes a pulled sail becomes part of the shell, and no longer disappears.

The lifespan is 90 minutes at the start, and 150 minutes at “Solar Sail Life” level 6 (max).

### How many does an ejector or silo launch per minute?

Key number: 20 / 5

An EM-Rail Ejector launches 20 Solar Sails per minute. Sails sprayed with Proliferator speed it up automatically to 25, 30 and 40 (Mk.I, Mk.II, Mk.III).

A Vertical Launching Silo launches 5 Small Carrier Rockets per minute. Sprayed, it is 6.25, 7.5 and 10.

### Can an ejector switch orbits when it can’t hit the current one?

Yes. Turn on “Auto Orbit Mode” in the ejector’s panel. When it can’t hit the current orbit, it picks one it can hit and keeps launching.

There has to be another orbit to switch to, so first create a few orbits with different inclinations in the Dyson Sphere panel. If the current orbit is the only one, the ejector stops and waits whenever it can’t hit it.

After switching, it keeps firing at the new orbit as long as it can hit it. It looks again only when it can’t, and your original orbit is among the ones it checks. If it can’t hit any, it waits.

“Apply All” on the panel applies this switch to all ejectors on the planet. It doesn’t change the orbit each one has selected.

### How do I add or delete a swarm orbit?

Open the Dyson Sphere panel (press Y by default). Click “Add Orbit” in the “Orbit List”, enter Orbit radius, Orbit inclination and Longitude of (AN), and confirm. Then pick this orbit in the ejector panel, or no sails go to it. Each system can have at most 20.

To delete an orbit, select it first, then click “Delete”.

- Has no Solar Sails on it: Deleted right away
- Still has Solar Sails on it: The orbit is disabled and ejectors can’t shoot to it anymore. The sails keep making power, and the orbit disappears by itself once they are all gone
- Already disabled: The button changes to “Recover”. Click it to enable the orbit again. Ejectors that used this orbit need to pick it again. Ejectors with “Auto Orbit Mode” on don’t need this
- Orbit 1: Can’t be deleted. The button is grayed out

If you don’t want to wait, open the orbit’s panel and click the button that removes Solar Sails. Then delete the orbit. Removed sails can’t be recovered.

### Does a Vertical Launching Silo need to face the star?

No. A silo has no angle limit, and other planets can’t block it. It launches day or night, at the equator or the poles.

You can put it on any planet in the system. It always feeds that system’s Dyson sphere.

It only needs three things: power, Small Carrier Rockets, and a node or frame on the Dyson sphere that still lacks structure.

### Why do Solar Sails take so long to attach to the shell?

Key number: 10/min

Nodes pull sails in one at a time. A node only pulls when both are true: its own structure points are full, and its part of a connected shell is not finished yet.

With frames but no shell, or with nodes not filled by rockets, not a single sail attaches, however many are in orbit.

Each node only fills its own part of the shell and stops when that is done. It does not help other nodes.

How many sails each node pulls per minute at most depends on “Solar Sail Attaching Speed”:

- Start: Per minute 10
- Level 1: Per minute 15
- Level 2: Per minute 30
- Level 3: Per minute 60
- Level 4: Per minute 120
- Level 5: Per minute 240
- Level 6: Per minute 360

So how fast the shell fills depends on how many nodes can pull and on that tech’s level. Launching more sails does not speed it up.

Which orbit a sail is on does not matter. A pulled sail lands on the shell 4 minutes later; the oldest launched sail goes first.

In the Statistics Panel, on the “Dyson Sphere” tab, the “Max Production Rate” of Cell Point is nodes that can pull times the speed per node. It does not check whether enough sails are in orbit.

### How many rockets does a node or frame take?

A node takes 30. A frame goes by the distance between its two nodes: 20 rockets per 600 m, rounded to a whole number of 600 m steps, with a minimum of 20.

Example: on a layer with a radius of 10,000 m, a frame spanning 30° is about 5200 m long and takes 180 rockets.

A Graticule Frame looks curved, but its length is still the shortest arc between its two nodes.

Click a frame in the Dyson Sphere panel to see its Structure Points. One rocket adds 1 point.

### How many Solar Sails does a full Dyson shell layer need?

One sail is 1 Cell Point. The number of sails follows the shell area, so doubling the radius takes about 4 times as many.

Filling a whole layer takes at least the numbers below. Power assumes a star with luminosity 1 and counts only the shell.

- 5000: Solar Sails 11.3 ×10,000, Power 1.7 GW
- 10000: Solar Sails 45.3 ×10,000, Power 6.8 GW
- 20000: Solar Sails 181.4 ×10,000, Power 27.2 GW
- 40000: Solar Sails 725.5 ×10,000, Power 109 GW

To see what a shell you drew needs, click it and check its Cell Points.

### How much power do sails, rockets and shell cells add?

Key number: 36 / 96 / 15 kW

All numbers below are at luminosity 1. Multiply by the star’s luminosity.

Solar Sail: 36 kW each while in orbit.

Rocket: one Small Carrier Rocket adds 1 Structure Point to a node, and each point makes 96 kW. Once the node is full at 30 points (2.88 MW), rockets go to its frames, also 96 kW per point.

Shell: power counts by Cell Point, 15 kW each. Each sail a node pulls in adds 1 Cell Point to the shell.

So a sail drops from 36 kW to 15 kW when it joins the shell, but it no longer expires.

Dark Fog hives in the system have Photon Receivers that drain power: each one cuts the total by 0.03% to 0.07%. The sphere (nodes, frames, shells) loses more than the swarm.

### Why can’t I place a node at a high latitude?

Nodes can only go within the Dyson sphere node latitude limit. It starts at 0°, and the Dyson Sphere Stress System tech raises it.

Past the limit you get “Latitude too high”. Both nodes at the ends of a frame must be within the limit.

Latitude is measured from the equator of that layer itself, so tilting the layer does not get around it. The current limit is in the upgrade info in the tech tree.

### How many shell layers and swarm orbits can one Dyson sphere have?

A Dyson sphere has up to 10 layers, and a Dyson Swarm up to 20 orbits. Each star system counts separately.

Two layers must differ in radius by at least 1000 m.

The radius of layers and swarm orbits must also stay at least 2200 m away from the orbit of the innermost planet.

### How many photons does a Ray Receiver make?

Key number: 6 / 12

Set to “Photon Generation”, at full power it makes 6 Critical Photons per minute, 12 with a Graviton Lens, and double that if the lens is sprayed with Mk.III.

A new one starts at only 40% speed and needs about 20 minutes at full strength to reach full. When the star is out of its sight, that progress drops back.

The receiver can keep working after sunset. If the Dyson Swarm or Dyson Sphere supplies too little power, photon production drops.

The dish sits 4.5 meters above the ground. Belts and Splitters on the ground can pass under it.

### What does the Ray Receiver window show?

Open a Ray Receiver. Here is what each item in the window means.

Upper half:
- Mode: “Power Generation” sends power into the grid. “Photon Generation” stores the energy as Critical Photons and needs “Dirac Inversion Mechanism” researched first
- Strength: How much of the rays it is getting now. 100% is full
- Continuously receive: Warm-up progress. It goes up slowly while rays are above 75%. It goes down while rays are below 75%
- Power figure with an arrow: How much power this receiver can make with the current rays and the power the Dyson sphere gives it. It stays the same even if the grid can’t use it all
- Max output: How much power this receiver can make with full rays and enough Dyson sphere power. The percentage in brackets is added by the Graviton Lens
- Ray receiving efficiency: The higher this number, the less power the receiver asks from the Dyson sphere to make the same output
- Grid load: Only with “Power Generation”. The percentage of generation capacity the grid is using. Over 100% means a shortage

Is there enough power:
- Requested power: Left of the slash is what it actually gets, right is what it wants
- Dyson Sphere’s status: Left of the slash is what all receivers in this system want, right is the sphere’s total output

The two slots:
- Lens slot: Holds a Graviton Lens. Needs “Planetary Ionosphere Utilization” researched first, otherwise it says “Locked”
- Product slot: Holds Critical Photons in Photon Generation. At 20 it shows “Product overflow” and stops

If the two lines with slashes turn orange, there isn’t enough Dyson sphere power for all receivers. Red means they get less than a tenth of what they ask for. When power is short, launch more Solar Sails or keep building the sphere. More receivers don’t help.

### Can a Dyson sphere power other systems?

Not directly. A Ray Receiver only receives from the Dyson sphere and swarm of its own system. Each system builds its own.

To use that power, you have to pack it into items and ship them back:

- Accumulator (full): What to do there Receivers make power, and an [Energy Exchanger](https://dspbp.com/en/tips/power/#energy-exchanger) charges Accumulators, How to use it here Discharge them in an Energy Exchanger and ship the empty ones back
- Critical Photon or Antimatter Fuel Rod: What to do there Set receivers to “Photon Generation” and process further, How to use it here Burn the fuel rods in an Artificial Star

Both travel through Interstellar Logistics Stations. One full Accumulator holds 540 MJ and one Antimatter Fuel Rod 7.2 GJ, about 13.3 full Accumulators, so it takes far less shipping.

### Why are Critical Photons so slow?

A new receiver runs at only 40% speed. It needs 20 minutes at full strength to reach full speed.

Check Strength on the receiver panel. Below 75%, the receiver starts losing warmup progress. At zero strength, photon production stops.

All receivers in a star system share the power from its Dyson Swarm and Dyson Sphere. A shortfall reduces output at every receiver by the same proportion.

Add a Graviton Lens: photons double, and the receiver keeps working for a while after the star sets (not on Desolus or gas giants). Spray the lens with Mk.III Proliferator to double it again. The Dark Fog Lens gives 4 times.

To use a lens you must first research Planetary Ionosphere Utilization.

Ray Transmission Efficiency cuts losses. It can raise photon output when power is short. With enough power, output stays the same.

Tip: build on the side of a tidally locked planet that faces the star. The star never sets, so it runs at full speed all the time.

### What is a Ray Receiver’s efficiency? What level of Ray Transmission Efficiency do I need?

Key number: level 9

With no upgrades: 30% when just built, and 58% once warmed up after about 20 minutes at full strength.

It passes 85% (about 86%) only at “Ray Transmission Efficiency” level 9, fully warmed up. The tech has no cap, and each level raises it more.

Higher efficiency draws less power from the Dyson sphere for the same output. Each receiver’s maximum power and photon output stay the same.

The “Maximum efficiency” achievement needs 100 receivers at 85% or more, so you need at least level 9.

The receiver’s panel shows its current efficiency.

### What slows down white science without a nearby O-type star?

The same number of Solar Sails generates less power around a dimmer star. If power runs short, Ray Receivers produce fewer Critical Photons and your white science line runs short of Antimatter.

Power from 1,000 Solar Sails in orbit.

- Luminosity 1: Power 36 MW
- Luminosity 2: Power 72 MW

These figures show power from sails alone, before any Dark Fog drain. To match 72 MW around a star with luminosity 1, keep 2,000 sails in orbit.

Check “Dyson Sphere’s status” on a receiver. If total demand on the left exceeds generation on the right, launch more sails or upgrade Ray Transmission Efficiency to cut losses. Extra receivers would share the same power.

With enough power, full ray strength and full warmup, a receiver without a Graviton Lens makes 6 Critical Photons per minute around either star. At that point, add receivers to increase output.

### Why does a Ray Receiver keep using Graviton Lenses when its Critical Photon output is full?

A Ray Receiver stops making Critical Photons when it has 20 in storage. The lens timer keeps running.

Each Graviton Lens lasts 10 minutes. When it runs out, the receiver starts using the next lens in storage. The same applies to Dark Fog Lenses.

For a long shutdown, stop feeding lenses, then click the lens slot with an empty hand to take out the spares.

### How many Solar Sails do I get back when I remove a completed Dyson Shell panel?

Removing a completed panel returns half of its Solar Sails to the Dyson Swarm. None go into your inventory.

For example, a completed panel with 1,000 Cell Points releases 500 Solar Sails into the swarm.

Their lifetime starts over when you remove the panel, using your current Solar Sail Life research.

### Do I get rockets back if I remove a node or frame?

You don’t get rockets back. When removed, each rocket put into nodes and frames turns into 4 Solar Sails that go back to the Dyson Swarm.

For example, the 30 rockets of a finished node turn into 120 sails. These sails start a new timer with your current Solar Sail Life and vanish when it runs out.

Removing a frame also removes the shells that rest on it. Removing a node removes its connected frames and shells too. Only half of [the sails spread on shells](https://dspbp.com/en/tips/dyson/#shell-remove-sails) return to the swarm.

### Why does the game lag after I build a Dyson sphere?

Solar sails in every system are calculated on the graphics card each frame, even when you are not in that system. The more sails, the heavier it gets; sail count matters most.

In the Dyson sphere panel, each layer and each orbit has an “In Game” display toggle. Turning off a layer stops drawing its shell. That helps when there are many shells. Turning off an orbit only hides it, and its sails are still calculated.

Build more shells and keep fewer sails in the Dyson Swarm: once a sail is absorbed into a shell, it leaves the swarm. Gaps left by sails that expired can be tidied with “Optimize Solar Sails Memory”.

To check whether the Dyson sphere is the cause, look at “Performance” in the statistics panel. There is no graphics setting that turns off the Dyson sphere. Some mods can turn off its rendering.

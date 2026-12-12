# Dyson Sphere Program Dyson sphere: launch rate, Solar Sails

How many an Ejector or Vertical Launching Silo fires per minute, why Solar Sails disappear, how much a Ray Receiver makes, and why the game lags.

Web page: https://dspbp.com/en/tips/dyson/

## Dyson sphere

### Why do Solar Sails disappear?

A Solar Sail has a lifespan and disappears when it runs out. The lifespan comes from the Solar Sail Life tech, and the current value is in the Solar Sail’s item description.

Dyson sphere nodes pull in sails that are about to expire. After 4 minutes they become part of the shell, and no longer disappear.

The lifespan is 90 minutes at the start, and 150 minutes at “Solar Sail Life” level 6 (max).

### How many does an ejector or silo launch per minute?

Key number: 20 / 5

An EM-Rail Ejector launches 20 Solar Sails per minute. With Proliferator on speedup it is 25, 30 and 40 (Mk.I, Mk.II, Mk.III).

A Vertical Launching Silo launches 5 Small Carrier Rockets per minute. Sprayed, it is 6.25, 7.5 and 10.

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

The “Solar Sail Attaching Speed” shown in the stats is nodes that can pull times the speed per node. It does not check whether enough sails are in orbit.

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

### How many photons does a Ray Receiver make?

Key number: 6 / 12

Set to “Photon Generation”, at full power it makes 6 Critical Photons per minute, 12 with a Graviton Lens, and double that if the lens is sprayed with Mk.III.

A new one starts at only 40% speed and takes about 20 minutes to reach full.

The receiver can keep working after sunset. If the Dyson Swarm or Dyson Sphere supplies too little power, photon production drops.

The dish sits 4.5 meters above the ground. Belts and Splitters on the ground can pass under it.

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

### Why does the game lag after I build a Dyson sphere?

Solar sails in every system are calculated on the graphics card each frame, even when you are not in that system. The more sails, the heavier it gets; sail count matters most.

In the Dyson sphere panel, each layer and each orbit has an “In Game” display toggle. Turning off a layer stops drawing its shell. That helps when there are many shells. Turning off an orbit only hides it, and its sails are still calculated.

Build more shells and keep fewer sails in the Dyson cloud: once a sail is absorbed into a shell, it leaves the cloud. Gaps left by sails that expired can be tidied with “Optimize Solar Sails Memory”.

To check whether the Dyson sphere is the cause, look at “Performance” in the statistics panel. There is no graphics setting that turns off the Dyson sphere. Some mods can turn off its rendering.

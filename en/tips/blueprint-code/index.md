# How to import a blueprint in Dyson Sphere Program

Paste a factory blueprint code into Share Code in the Blueprint Library. Follow the screenshots to save and place it, and learn why Ctrl+V can bring up an older blueprint.

Web page: https://dspbp.com/en/tips/blueprint-code/

## Using blueprints

### How do I import a blueprint code from a website? Why does Ctrl+V bring up an old blueprint?

1. Open the Blueprint Library. After researching Mass Construction, copy the entire blueprint code, return to the game and press the letter O or the number 0. Ctrl+V also opens the library if the in-game blueprint clipboard is empty. If it already holds a blueprint, Ctrl+V enters blueprint paste mode. To import a code from the web, use Paste in step 3.

2. Create an empty blueprint. Click the paper with a plus sign immediately to the right of the scissors at the top left. Its tooltip says New Empty Blueprint. The book with a plus sign creates a New Blueprint Book.

3. Paste the code. Click the empty blueprint once. In the Share Code row on the right, click Paste, between Copy and Facility Only. Paste imports the icons and description too. Choose Facility Only to keep the existing ones.

4. Save the blueprint. Check the Components count (or Foundations for a foundation-only blueprint), then click Save Changes at the bottom right. Saving over an existing blueprint replaces its contents.

5. Use the blueprint. Double-click the saved blueprint and choose where to build it on the planet.

### Can I paste a blueprint with buildings I don’t have?

Yes. Buildings you have are used directly, and the ones you don’t are placed as green ghosts.

Once you have that building in your inventory, the mecha fills nearby ghosts automatically, and Construction Drones build them. It does not refill while the mecha is flying in space.

You can also hold the left mouse button on a ghost to build it by hand.

### Can a blueprint be mirrored?

No. A pasted blueprint can only turn by 90° (180° for large multi-latitude blueprints); the game has no mirror or flip.

To change the belt or building tiers of a whole blueprint, use the [Blueprint Viewer](https://dspbp.com/en/viewer/): paste the blueprint code and swap tiers for logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator across the whole blueprint.

One-click adjust has three settings: highest (Dark Fog), highest and lowest. Then click Copy blueprint and paste it back into the game.

The viewer also shows what the blueprint makes per minute, what has to be brought in, which buildings to prepare and how much power it uses.

### Where do Dyson sphere blueprints go?

Dyson sphere blueprints start with DYBP:, factory blueprints with BLUEPRINT:. They are not interchangeable.

Paste them in the Dyson sphere editor: single shell layer, all shell layers, Dyson swarm orbits and the whole sphere each have their own paste button.

If the clipboard holds the wrong type, that paste button is greyed out.

## Appendix · Blueprint code format

### What parts make up a blueprint code?

Key number: H4sI

It starts with BLUEPRINT:, then a run of comma-separated header fields: format version, icon layout, 5 icons, save time, game version, name and more. Version 0.10.35 saves format version 1, followed by the author and a description.

Inside one pair of double quotes is Base64 of gzip-compressed building data, so it always starts with H4sI.

After the last double quote comes a 32-digit hexadecimal checksum.

The save time is in .NET ticks: counted from year 1, adding 1 every 100 nanoseconds.

### How is the checksum computed?

It is a hash of all the text before the last double quote.

It is the game's own modified MD5: two of the starting values differ from standard MD5, so an off-the-shelf MD5 library gives the wrong result.

The game checks it first and errors out on a mismatch. So after you change the name, description or building data, recompute the checksum.

### How is the binary data laid out?

Little-endian.

It starts with 7 int32 values: version, cursor position x and y, cursor area, width and height of the selection, main area index.

Then 1 byte for the number of areas, and 14 bytes per area: index, parent area, latitude anchor, cells around the planet divided by 5, offset, width and height. Large blueprints that span latitudes are put together from several areas.

Then an int32 for the number of buildings, followed by the buildings one by one.

### What is stored in one building record?

It starts with an int32 that sets the format: -101 and -102 are the new formats from 0.10.31 (-102 adds a string after the parameters, used by Holographic Beacons), -100 is from 0.10.30, and other numbers are older formats.

Then the index, item ID, model index and area. Position x and y are in cells (east, north), z is in levels (one level is 4/3 m). Rotation is in degrees: 0 is north, 90 is east. In the new formats only sorters store the positions of both ends.

Then the links: the index and slot number of the building connected on the output and input side (-1 means not connected), the recipe ID and the filter item ID.

Last the parameters: a count (int16) followed by that many int32. Logistics stations always have 2,048.

The code we use to read and write blueprints is in src/vendor/codec of the [source code](https://github.com/zoujack018/dsp-handcraft), open source under GPL-3.0.

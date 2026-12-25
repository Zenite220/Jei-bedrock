# Runtime dump of the Java mod

Large parts of Modern Industrialization (machine slots, multiblock shapes, material parts, fuel values, item properties)
exist only as code, not as files in the jar. This small mod loads next to it, waits for registration to finish, writes the
registries to JSON and exits. No server or world is started.

The result is committed as `source/mi-dump-2.5.14.tar.xz`, so none of this is needed to build the port. To redo it:

1. Install a NeoForge **21.1.268** server for Minecraft 1.21.1 into a directory (JDK 21).
2. Put `Modern-Industrialization-2.5.14.jar` in its `mods/` as `mi.jar`, and GuideME 21.1.x as `guideme.jar`.
3. Unpack `META-INF/jarjar/GrandPower-3.0.0.jar` out of the mod jar into `dl/` in the same directory.
4. Run `./build.sh <that directory> <output directory>`; the JSON files appear in `<output directory>/json`.

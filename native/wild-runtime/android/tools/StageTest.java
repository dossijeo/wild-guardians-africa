package game.wild;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public final class StageTest {
    private static void check(boolean value) {
        if (!value) throw new AssertionError();
    }

    interface Check { void run() throws IOException; }
    private static void reject(Check fn) throws IOException {
        try {
            fn.run();
            throw new AssertionError("Invalid archive accepted");
        } catch (IOException expected) {}
    }

    private static void embedded() throws IOException {
        Path apk = Files.createTempFile("test", ".apk");
        try {
            ByteBuffer b = ByteBuffer.allocate(97).order(ByteOrder.LITTLE_ENDIAN);
            b.position(13);
            b.putInt(0x31535257).putInt(1).putInt(42).putInt(0).putLong(65);
            b.putLong(64).putLong(1).put((byte) 1).put((byte) 'a');
            b.put(77, (byte) 99);
            Files.write(apk, b.array());
            Region archive = new Region(apk.toString(), 13, 65);
            Region entry = archive.members().get("a");
            check(entry.offset == 77 && entry.length == 1 && entry.read(0, 1).get() == 99);
            reject(() -> entry.read(1, 1));
            reject(() -> new Region(apk.toString(), Long.MAX_VALUE, 1));
            reject(() -> new Region(apk.toString(), 13, 64).members());
            for (int p : new int[]{0, 4, 8, 12, 16, 24, 32, 40, 41}) {
                byte[] damaged = b.array().clone();
                damaged[13 + p] = (byte) 255;
                Files.write(apk, damaged);
                reject(archive::members);
            }
        } finally {
            Files.deleteIfExists(apk);
        }
    }

    public static void main(String[] args) throws IOException {
        embedded();
        List<String> first = DeliveryPlan.campaign(0, 0, false);
        check(DeliveryPlan.missing(DeliveryPlan.request(), List.of()).isEmpty());
        List<String> warm = DeliveryPlan.missing(DeliveryPlan.preload(), List.of());
        check(warm.equals(List.of("campaign", "labs", "actor_guardian", "actor_youngmale",
                "actor_youngfemale", "actor_oldermale", "actor_olderfemale")));
        check(DeliveryPlan.missing(DeliveryPlan.preload(), first).isEmpty());
        check(DeliveryPlan.missing(DeliveryPlan.preload(), warm.subList(1, 7)).equals(List.of("campaign")));
        check(DeliveryPlan.canRepair(first, "biome0", List.of()));
        check(!DeliveryPlan.canRepair(first, "biome0", List.of("biome0")));
        check(!DeliveryPlan.canRepair(first, "biome1", List.of()));
        check(!DeliveryPlan.canRepair(first, "foundation", List.of()));
        List<String> chapter = DeliveryPlan.film(2, 0, 0, false);
        check(!DeliveryPlan.canRepair(chapter, "biome0", List.of()));
        check(DeliveryPlan.canRepair(chapter, "film_02", List.of()));
        check(DeliveryPlan.missing(DeliveryPlan.campaign(0, 0, false), List.of()).size() == 15);
        check(DeliveryPlan.request("labs").equals(List.of("foundation", "labs")));
        check(DeliveryPlan.PACKS.get("foundation").containsAll(List.of("licenses/ga.txt",
                "licenses/banga.txt", "licenses/bangaAuthors.txt", "loading/audio.wrs")));
        check(DeliveryPlan.PACKS.get("campaign").containsAll(List.of(
                "loading/maize-morph.wgm", "loading/soil.rgba", "loading/mesa.rgba")));
        check(DeliveryPlan.PACKS.get("labs").contains("wild-labs.wgl"));
        check(DeliveryPlan.request().equals(List.of("foundation")));
        check(DeliveryPlan.missing(first, DeliveryPlan.request()).size() == first.size() - 1);
        check(first.containsAll(List.of("campaign", "foundation", "tutorial", "actor_rhino", "actor_guardian")));
        check(first.contains("labs") && !first.contains("film_02") && !first.contains("score_b"));
        for (int biome = 0; biome < 6; biome++) {
            for (int culture = 0; culture < 5; culture++) {
                List<String> scene = DeliveryPlan.campaign(biome, culture, false);
                check(scene.containsAll(warm));
                check(scene.size() == 16 && scene.containsAll(List.of("foundation", "labs", "campaign", "biome" + biome, "culture" + culture)));
            }
        }
        check(DeliveryPlan.missing(DeliveryPlan.campaign(0, 0, true), first).equals(List.of("score_a", "score_b")));
        check(DeliveryPlan.missing(first, first).isEmpty());
        check(DeliveryPlan.missing(DeliveryPlan.request("biome2", "biome2"), first).equals(List.of("biome2")));
        check(DeliveryPlan.missing(DeliveryPlan.film(2, 0, 0, false), first).equals(List.of("film_02")));
        check(DeliveryPlan.film(10, -1, -1, false).equals(List.of("foundation", "film_10")));
        try {
            DeliveryPlan.request("../player");
            throw new AssertionError();
        } catch (IllegalArgumentException expected) {}
        Path root = Path.of(args[0]).toRealPath();
        Set<String> seen = new HashSet<>();
        long initial = 0, bytes = 0;
        int archives = 0, members = 0;
        Set<String> formats = Set.of(".opus", ".png", ".wgl", ".wvg", ".wgs1", ".wga", ".wgc1", ".wgm2", ".wgf");
        for (var pack : DeliveryPlan.PACKS.entrySet()) {
            check(pack.getKey().matches("[a-z][a-z0-9_]*"));
            for (String name : pack.getValue()) {
                check(seen.add(name) && !name.startsWith("opening/"));
                Path input = Stage.source(root, name);
                long length = Files.size(input);
                if (name.equals("loading/soil.rgba")) check(length == 1024 * 1024 * 4);
                if (name.equals("loading/mesa.rgba")) check(length == 1024 * 400 * 4);
                if (name.equals("loading/maize-morph.wgm")) {
                    check(length >= 128 && length <= 32 * 1024 * 1024);
                    ByteBuffer header = new Region(input.toString(), 0, length).read(0, 16)
                            .order(ByteOrder.LITTLE_ENDIAN);
                    check(header.getInt() == 0x314d4757 && header.getInt() == 1 &&
                            header.getInt() == 4 && header.getInt() == 88);
                }
                bytes += length;
                if (first.contains(pack.getKey())) initial += length;
                if (!name.endsWith(".wrs")) continue;
                archives++;
                for (var entry : new Region(input.toString(), 0, length).members().entrySet()) {
                    String key = entry.getKey();
                    int ext = key.lastIndexOf('.');
                    if (ext < 0 || !formats.contains(key.substring(ext)))
                        throw new IOException("Unexpected Android archive member " + name + "/" + key);
                    Region member = entry.getValue();
                    member.read(0, 1);
                    member.read(member.length - 1, 1);
                    members++;
                }
            }
        }
        check(seen.stream().noneMatch(n -> n.startsWith("engine/") || n.endsWith(".js") || n.endsWith(".wasm")));
        check(archives == 40 && seen.size() == 63 && first.size() < DeliveryPlan.PACKS.size());
        System.out.printf("OK %d packs, %d files, %d WRS, %d members, %d bytes, campaign %d packs %d bytes%n",
                DeliveryPlan.PACKS.size(), seen.size(), archives, members, bytes, first.size(), initial);
    }
}

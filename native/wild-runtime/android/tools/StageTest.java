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
        List<String> first = DeliveryPlan.firstCampaign();
        check(DeliveryPlan.request().equals(List.of("foundation")));
        check(DeliveryPlan.missing(first, DeliveryPlan.request()).size() == first.size() - 1);
        check(first.containsAll(List.of("cinema", "campaign", "foundation")));
        check(!first.contains("labs") && !first.contains("film_02") && !first.contains("score_b"));
        check(DeliveryPlan.missing(first, first).isEmpty());
        check(DeliveryPlan.missing(DeliveryPlan.request("biome2", "biome2"), first).equals(List.of("biome2")));
        check(DeliveryPlan.missing(DeliveryPlan.request("film_02"), first).equals(List.of("film_02")));
        try {
            DeliveryPlan.request("../player");
            throw new AssertionError();
        } catch (IllegalArgumentException expected) {}
        Path root = Path.of(args[0]).toRealPath();
        Set<String> seen = new HashSet<>();
        long initial = 0, bytes = 0;
        int archives = 0, members = 0;
        for (var pack : DeliveryPlan.PACKS.entrySet()) {
            check(pack.getKey().matches("[a-z][a-z0-9_]*"));
            for (String name : pack.getValue()) {
                check(seen.add(name) && !name.startsWith("opening/"));
                Path input = Stage.source(root, name);
                long length = Files.size(input);
                bytes += length;
                if (first.contains(pack.getKey())) initial += length;
                if (!name.endsWith(".wrs")) continue;
                archives++;
                for (Region member : new Region(input.toString(), 0, length).members().values()) {
                    member.read(0, 1);
                    member.read(member.length - 1, 1);
                    members++;
                }
            }
        }
        check(archives == 40 && seen.size() == 60 && first.size() < DeliveryPlan.PACKS.size());
        System.out.printf("OK %d packs, %d files, %d WRS, %d members, %d bytes, campaign %d packs %d bytes%n",
                DeliveryPlan.PACKS.size(), seen.size(), archives, members, bytes, first.size(), initial);
    }
}

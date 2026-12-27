package game.wild;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

// Compare decompressed bytes, not ZIP sizes. The Play delivery service owns
// transport compression and can repackage a module for each device.
public final class BundleTest {
    private static void compare(ZipFile zip, String key, Path file) throws IOException {
        ZipEntry entry = zip.getEntry(key);
        if (entry == null || entry.getSize() != Files.size(file)) throw new IOException("Missing or short " + key);
        try (InputStream a = zip.getInputStream(entry); InputStream b = Files.newInputStream(file)) {
            byte[] x = new byte[65536], y = new byte[65536];
            while (true) {
                int n = a.readNBytes(x, 0, x.length);
                if (b.readNBytes(y, 0, y.length) != n || !Arrays.equals(x, 0, n, y, 0, n))
                    throw new IOException("Different asset " + key);
                if (n == 0) return;
            }
        }
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 3) throw new IllegalArgumentException("Expected AAB, game root, opening MP4");
        Path root = Path.of(args[1]).toRealPath();
        try (ZipFile zip = new ZipFile(args[0])) {
            compare(zip, "base/res/raw/opening.mp4", Path.of(args[2]));
            Set<String> expected = new HashSet<>();
            for (var pack : DeliveryPlan.PACKS.entrySet()) {
                for (String file : pack.getValue()) {
                    String key = pack.getKey() + "/assets/" + file;
                    compare(zip, key, Stage.source(root, file));
                    expected.add(key);
                }
            }
            var entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String key = entry.getName();
                if (entry.isDirectory()) continue;
                if (key.contains("/assets/") && !expected.remove(key)) throw new IOException("Unexpected asset " + key);
            }
            if (!expected.isEmpty()) throw new IOException("Missing assets " + expected);
            System.out.println("OK opening and assets in all " + DeliveryPlan.PACKS.size() + " packs");
        }
    }
}

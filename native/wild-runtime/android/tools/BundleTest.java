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

    private static void nativeLibrary(ZipFile zip, String abi, String name) throws IOException {
        String key = "base/lib/" + abi + "/lib" + name + ".so";
        ZipEntry entry = zip.getEntry(key);
        if (entry == null) throw new IOException("Missing " + key);
        try (InputStream input = zip.getInputStream(entry)) {
            byte[] header = input.readNBytes(20);
            int machine = abi.equals("arm64-v8a") ? 183 : 62;
            if (header.length != 20 || header[0] != 127 || header[1] != 'E' || header[2] != 'L'
                    || header[3] != 'F' || header[4] != 2 || header[5] != 1
                    || (header[18] & 255) != machine || header[19] != 0)
                throw new IOException("Unexpected ELF machine " + key);
        }
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 3) throw new IllegalArgumentException("Expected AAB, game root, opening MP4");
        Path root = Path.of(args[1]).toRealPath();
        try (ZipFile zip = new ZipFile(args[0])) {
            compare(zip, "base/res/raw/opening.mp4", Path.of(args[2]));
            var notices = zip.getEntry("base/res/raw/wild_licenses.txt");
            if (notices == null) throw new IOException("Missing notices");
            try (var stream = zip.getInputStream(notices)) {
                String text = new String(stream.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                if (!text.contains(Files.readString(Stage.source(root, "licenses/astcenc.txt"))))
                    throw new IOException("Missing ASTC license");
            }
            int platforms = 0;
            for (String abi : new String[]{"arm64-v8a", "x86_64"}) {
                if (zip.getEntry("base/lib/" + abi + "/libmain.so") == null) continue;
                nativeLibrary(zip, abi, "main");
                nativeLibrary(zip, abi, "SDL3");
                platforms++;
                System.out.println("OK native SDL3 engine " + abi);
            }
            if (platforms == 0) throw new IOException("Missing SDL3 engine");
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
                String lower = key.toLowerCase(java.util.Locale.ROOT);
                if (lower.matches(".*\\.([cm]?js|wasm|html?)") || lower.contains("/assets/engine/"))
                    throw new IOException("Unexpected script runtime asset " + key);
                if (key.contains("/assets/") && !expected.remove(key)) throw new IOException("Unexpected asset " + key);
            }
            if (!expected.isEmpty()) throw new IOException("Missing assets " + expected);
            System.out.println("OK opening and assets in all " + DeliveryPlan.PACKS.size() + " packs");
        }
    }
}

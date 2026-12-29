package game.wild;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;

public final class Stage {
    static Path source(Path root, String name) throws IOException {
        Path input = root.resolve(name).toRealPath();
        if (!input.startsWith(root) || !Files.isRegularFile(input) || Files.size(input) == 0)
            throw new IOException("Missing or unsafe asset " + name);
        return input;
    }

    private static void stage(Path input, Path output) throws IOException {
        Files.createDirectories(output.getParent());
        try {
            Files.createLink(output, input);
        } catch (IOException | UnsupportedOperationException unavailable) {
            Files.copy(input, output);
        }
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 4) throw new IllegalArgumentException("Expected game root, opening MP4, new directory, SDL license");
        Path root = Path.of(args[0]).toRealPath(), intro = Path.of(args[1]).toRealPath();
        Path out = Path.of(args[2]).toAbsolutePath().normalize();
        if (!Files.isRegularFile(intro) || Files.size(intro) == 0 || out.startsWith(root))
            throw new IOException("Invalid opening or staging location");
        Files.createDirectory(out);
        stage(intro, out.resolve("base/raw/opening.mp4"));
        StringBuilder notices = new StringBuilder("SDL3\n").append(Files.readString(Path.of(args[3])));
        for (String file : new String[]{"meshoptimizer.txt", "json-license.txt", "bcdec.txt",
                "ogg.txt", "opus.txt", "opusfile.txt", "astcenc.txt"}) {
            notices.append("\n\n").append(file).append("\n").append(Files.readString(source(root, "licenses/" + file)));
        }
        Files.writeString(out.resolve("base/raw/wild_licenses.txt"), notices);
        Set<String> seen = new HashSet<>();
        long bytes = 0;
        for (var pack : DeliveryPlan.PACKS.entrySet()) {
            Path assets = out.resolve("packs").resolve(pack.getKey()).resolve("src/main/assets");
            long size = 0;
            for (String name : pack.getValue()) {
                if (!seen.add(name)) throw new IOException("Duplicate asset " + name);
                Path input = source(root, name);
                if (name.endsWith(".wrs")) new Region(input.toString(), 0, Files.size(input)).members();
                stage(input, assets.resolve(name));
                size += Files.size(input);
            }
            System.out.println(pack.getKey() + " " + size);
            bytes += size;
        }
        // Publish the module list only once all inputs have passed validation.
        Files.write(out.resolve("packs.txt"), DeliveryPlan.PACKS.keySet());
        System.out.printf("%d packs, %d files, %d bytes, opening %d bytes%n",
                DeliveryPlan.PACKS.size(), seen.size(), bytes, Files.size(intro));
    }
}

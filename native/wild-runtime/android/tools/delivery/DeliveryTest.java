package game.wild;

import com.android.aapt.Resources.XmlElement;
import com.android.aapt.Resources.XmlNode;
import java.io.IOException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

// Host-only check against bundletool's protobuf classes and local-testing splits.
// The Android app itself has no dependency on bundletool.
public final class DeliveryTest {
    private static XmlElement child(XmlElement parent, String name) throws IOException {
        var children = parent.getChildList().stream().map(XmlNode::getElement)
                .filter(c -> name.equals(c.getName())).toList();
        if (children.size() != 1) throw new IOException("Expected one " + name + " under " + parent.getName());
        return children.get(0);
    }

    private static XmlElement manifest(ZipFile bundle, String name) throws IOException {
        var entry = bundle.getEntry(name + "/manifest/AndroidManifest.xml");
        if (entry == null) throw new IOException("Missing manifest for " + name);
        try (var stream = bundle.getInputStream(entry)) {
            return XmlNode.parseFrom(stream).getElement();
        }
    }

    private static int sdk(XmlElement element, String name) throws IOException {
        for (var a : element.getAttributeList()) {
            if (!name.equals(a.getName())) continue;
            if (a.hasCompiledItem() && a.getCompiledItem().hasPrim())
                return a.getCompiledItem().getPrim().getIntDecimalValue();
            return Integer.parseInt(a.getValue());
        }
        throw new IOException("Missing " + name);
    }

    private static long compare(ZipFile bundle, String pack, ZipFile apk, String key) throws IOException {
        ZipEntry source = bundle.getEntry(pack + "/" + key), split = apk.getEntry(key);
        if (source == null || split == null || split.getMethod() != ZipEntry.STORED ||
                source.getSize() <= 0 || source.getSize() != split.getSize())
            throw new IOException("Missing, compressed or invalid slice " + pack + "/" + key);
        try (var one = bundle.getInputStream(source); var two = apk.getInputStream(split)) {
            byte[] a = new byte[65536], b = new byte[a.length];
            long total = 0;
            while (true) {
                int n = one.readNBytes(a, 0, a.length);
                if (two.readNBytes(b, 0, b.length) != n || !Arrays.equals(a, 0, n, b, 0, n))
                    throw new IOException("Different split content " + key);
                if (n == 0) break;
                total += n;
            }
            if (total != source.getSize()) throw new IOException("Truncated " + key);
            return total;
        }
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 2) throw new IllegalArgumentException("Expected bundle and local-testing APK directory");
        Path root = Path.of(args[1]);
        try (var bundle = new ZipFile(args[0])) {
            var sdk = child(manifest(bundle, "base"), "uses-sdk");
            if (sdk(sdk, "minSdkVersion") != 29 || sdk(sdk, "targetSdkVersion") != 37)
                throw new IOException("Unexpected Android API range");
            int files = 0, archives = 0;
            long bytes = 0, foundation = 0;
            for (var pack : DeliveryPlan.PACKS.entrySet()) {
                String name = pack.getKey();
                boolean install = name.equals("foundation");
                var delivery = child(child(manifest(bundle, name), "module"), "delivery");
                child(delivery, install ? "install-time" : "on-demand");
                if (delivery.getChildList().stream().filter(XmlNode::hasElement).count() != 1)
                    throw new IOException("Ambiguous delivery for " + name);
                try (var apk = new ZipFile(root.resolve("asset-slices/" + name + "-master.apk").toFile())) {
                    for (String file : pack.getValue()) {
                        long length = compare(bundle, name, apk, "assets/" + file);
                        bytes += length;
                        if (install) foundation += length;
                        if (file.endsWith(".wrs")) ++archives;
                        ++files;
                    }
                }
            }
            if (foundation == 0 || foundation >= bytes) throw new IOException("Invalid install-time content");
            System.out.printf("API 29-37, foundation %d bytes, %d on demand, %d stored assets, %d WRS, %d bytes OK%n",
                    foundation, DeliveryPlan.PACKS.size() - 1, files, archives, bytes);
        }
    }
}

import java.io.OutputStream;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Set;
import java.util.jar.JarFile;

// Independent check for a downloaded beta AAB. No key store or network required.
public final class VerifyUpload {
    private static final String UPLOAD_SHA256 =
        "556f7aee128a15e461e7be212f0c87e01b61d3829190402c5a4c0c71c9625067";

    public static void main(String[] args) throws Exception {
        if (args.length != 1) throw new IllegalArgumentException("Expected a signed .aab file");
        var files = new HashSet<String>();
        int manifests = 0;
        var digest = MessageDigest.getInstance("SHA-256");
        var metadata = Set.of("META-INF/MANIFEST.MF", "META-INF/WILD-GUA.SF", "META-INF/WILD-GUA.RSA");
        try (var jar = new JarFile(Path.of(args[0]).toFile(), true)) {
            var entries = jar.entries();
            while (entries.hasMoreElements()) {
                var entry = entries.nextElement();
                var name = entry.getName();
                if (entry.isDirectory()) continue;
                if (!files.add(name)) throw new SecurityException("Duplicate entry " + name);
                // JAR verification only finishes after reading the complete stream.
                try (var input = jar.getInputStream(entry)) {
                    input.transferTo(OutputStream.nullOutputStream());
                }
                if (metadata.contains(name)) continue;
                var signers = entry.getCodeSigners();
                if (signers == null || signers.length != 1)
                    throw new SecurityException("Missing or ambiguous signature on " + name);
                var cert = (X509Certificate) signers[0].getSignerCertPath().getCertificates().get(0);
                cert.checkValidity();
                var actual = HexFormat.of().formatHex(digest.digest(cert.getEncoded()));
                if (!UPLOAD_SHA256.equals(actual)) throw new SecurityException("Wrong upload certificate");
                if (name.endsWith("/manifest/AndroidManifest.xml")) manifests++;
            }
        }
        if (!files.containsAll(metadata) || manifests != 38 ||
            !files.contains("base/manifest/AndroidManifest.xml") || !files.contains("BundleConfig.pb"))
            throw new SecurityException("Expected base app and 37 asset packs");
        for (String abi : Set.of("arm64-v8a", "x86_64")) {
            for (String lib : Set.of("libmain.so", "libSDL3.so")) {
                if (!files.contains("base/lib/" + abi + "/" + lib))
                    throw new SecurityException("Missing " + lib + " for " + abi);
            }
        }
        System.out.println("Verified " + (files.size() - metadata.size()) +
            " signed entries, 37 asset packs and both ABIs. Upload SHA-256 " + UPLOAD_SHA256);
    }
}

package game.wild;

import android.app.Activity;
import android.util.Log;

import com.google.android.play.core.assetpacks.AssetLocation;
import com.google.android.play.core.assetpacks.AssetPackLocation;
import com.google.android.play.core.assetpacks.AssetPackManager;
import com.google.android.play.core.assetpacks.AssetPackManagerFactory;
import com.google.android.play.core.assetpacks.AssetPackState;
import com.google.android.play.core.assetpacks.AssetPackStateUpdateListener;
import com.google.android.play.core.assetpacks.AssetPackStates;
import com.google.android.play.core.assetpacks.model.AssetPackStatus;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class PackDelivery {
    interface View {
        String text(String es, String en);
        void progress(String text, int percent);
        void action(String text, String button, Runnable callback);
        void ready(Map<String, Region> assets);
    }

    private final Activity activity;
    private final View view;
    private final AssetPackManager play;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Map<String, AssetPackState> states = new HashMap<>();
    private AssetPackStateUpdateListener listener;
    private int generation;
    private final HashSet<String> attempted = new HashSet<>();

    private static final class InvalidPack extends IOException {
        final String pack;
        InvalidPack(String pack, String message, IOException cause) {
            super(message, cause);
            this.pack = pack;
        }
    }

    PackDelivery(Activity activity, View view) {
        this.activity = activity;
        this.view = view;
        play = AssetPackManagerFactory.getInstance(activity);
    }

    void stop() {
        generation++;
        if (listener != null) play.unregisterListener(listener);
        listener = null;
        states.clear();
    }

    void close() {
        stop();
        io.shutdownNow();
    }

    void load(List<String> plan) {
        attempted.clear();
        checkInstalled(plan);
    }

    private void checkInstalled(List<String> plan) {
        stop();
        int id = generation;
        view.progress(view.text("Comprobando recursos", "Checking assets"), -1);
        io.execute(() -> {
            List<String> installed = new ArrayList<>();
            for (String name : plan) {
                if (play.getPackLocation(name) != null) installed.add(name);
            }
            List<String> missing = DeliveryPlan.missing(plan, installed);
            activity.runOnUiThread(() -> {
                if (generation != id) return;
                if (missing.isEmpty()) open(plan);
                else fetch(id, plan, missing);
            });
        });
    }

    // Play returns the current state for packs already in flight. Register
    // first so a fast local delivery cannot finish between fetch and watch.
    private void fetch(int id, List<String> plan, List<String> missing) {
        view.progress(view.text("Preparando descarga", "Preparing download"), -1);
        attempted.addAll(missing);
        listener = pack -> {
            if (generation != id || !missing.contains(pack.name())) return;
            states.put(pack.name(), pack);
            update(id, plan, missing);
        };
        play.registerListener(listener);
        Log.d("WildDelivery", "Requesting " + missing.size() + " missing packs");
        play.fetch(missing).addOnSuccessListener(result -> merge(id, plan, missing, result))
                .addOnFailureListener(error -> fail(id, plan, error));
    }

    private void merge(int id, List<String> plan, List<String> missing, AssetPackStates snapshot) {
        if (id != generation) return;
        // A listener event may already be newer than the fetch response.
        for (String name : missing) {
            AssetPackState pack = snapshot.packStates().get(name);
            if (pack != null) states.putIfAbsent(name, pack);
        }
        update(id, plan, missing);
    }

    private void update(int id, List<String> plan, List<String> missing) {
        int complete = 0;
        boolean wifi = false, permission = false;
        long bytes = 0, total = 0;
        for (AssetPackState pack : states.values()) {
            switch (pack.status()) {
                case AssetPackStatus.COMPLETED:
                    complete++;
                    break;
                case AssetPackStatus.REQUIRES_USER_CONFIRMATION:
                    permission = true;
                    break;
                case AssetPackStatus.WAITING_FOR_WIFI:
                    wifi = true;
                    break;
                case AssetPackStatus.FAILED:
                case AssetPackStatus.CANCELED:
                case AssetPackStatus.NOT_INSTALLED:
                case AssetPackStatus.UNKNOWN:
                    fail(id, plan, new IOException(pack.name() + " " + pack.status() + " " + pack.errorCode()));
                    return;
            }
            bytes += pack.bytesDownloaded();
            total += pack.totalBytesToDownload();
        }
        if (permission || wifi) {
            // Keep watching while Play waits for Wi-Fi. Only ask to use
            // mobile data if the player explicitly chooses that option.
            view.action(permission ? view.text("Google Play necesita tu permiso para continuar",
                            "Google Play needs your permission to continue")
                    : view.text("Esperando una conexión wifi", "Waiting for Wi-Fi"),
                    permission ? view.text("Continuar", "Continue") : view.text("Usar datos móviles", "Use mobile data"),
                    () -> {
                        if (generation != id) return;
                        view.progress(view.text("Esperando a Google Play", "Waiting for Google Play"), -1);
                        play.showConfirmationDialog(activity).addOnSuccessListener(result -> {
                            if (generation != id) return;
                            if (result == Activity.RESULT_OK) checkInstalled(plan);
                            else update(id, plan, missing);
                        }).addOnFailureListener(error -> fail(id, plan, error));
                    });
        } else if (complete == missing.size()) open(plan);
        else if (bytes < total) {
            int pct = (int) (bytes * 100 / total);
            view.progress(view.text("Descargando recursos   ", "Downloading assets   ") + pct + "%", pct);
        } else view.progress(view.text("Instalando paquetes   ", "Installing packs   ") + complete + " / " + missing.size(), -1);
    }

    static Map<String, Region> resolve(AssetPackManager play, List<String> plan) throws IOException {
        Map<String, Region> files = new LinkedHashMap<>();
        for (String pack : plan) {
            AssetPackLocation location = play.getPackLocation(pack);
            String directory = location != null ? location.assetsPath() : null;
            File root = directory != null ? new File(directory).getCanonicalFile() : null;
            for (String key : DeliveryPlan.PACKS.get(pack)) {
                String path;
                long start, bytes;
                if (root != null) {
                    File entry = new File(root, key);
                    File file = entry.getCanonicalFile();
                    if (!file.getPath().startsWith(root.getPath() + File.separator))
                        throw new IOException("Invalid asset path " + pack + "/" + key);
                    if (!file.isFile()) {
                        IOException missing = new IOException("Missing " + pack + "/" + key);
                        // Only a confirmed missing entry in an existing extracted pack is repairable.
                        // Leave inaccessible entries, directories and indeterminate I/O to Retry.
                        if (root.isDirectory() && entry.equals(file)
                                && Files.notExists(entry.toPath(), LinkOption.NOFOLLOW_LINKS))
                            throw new InvalidPack(pack, missing.getMessage(), missing);
                        throw missing;
                    }
                    path = file.getPath();
                    start = 0;
                    bytes = file.length();
                } else {
                    AssetLocation asset = play.getAssetLocation(pack, key);
                    if (asset == null) throw new IOException("Missing " + pack + "/" + key);
                    path = asset.path();
                    start = asset.offset();
                    bytes = asset.size();
                }
                try {
                    Region region = new Region(path, start, bytes);
                    if (key.endsWith(".wrs")) region.members();
                    files.put(key, region);
                } catch (IOException cause) {
                    String reason = "Invalid " + pack + "/" + key + " offset=" + start
                            + " bytes=" + bytes + " available=" + new File(path).length();
                    if (root != null && cause instanceof Region.Invalid)
                        throw new InvalidPack(pack, reason, cause);
                    throw new IOException(reason, cause);
                }
            }
        }
        return Collections.unmodifiableMap(files);
    }

    private void open(List<String> plan) {
        stop();
        int id = generation;
        view.progress(view.text("Verificando archivos", "Verifying files"), -1);
        io.execute(() -> {
            try {
                Map<String, Region> files = resolve(play, plan);
                activity.runOnUiThread(() -> {
                    if (generation == id) view.ready(files);
                });
            } catch (InvalidPack error) {
                activity.runOnUiThread(() -> repair(id, plan, error));
            } catch (IOException error) {
                activity.runOnUiThread(() -> fail(id, plan, error));
            }
        });
    }

    private void repair(int id, List<String> plan, InvalidPack error) {
        if (generation != id) return;
        String pack = error.pack;
        if (!DeliveryPlan.canRepair(plan, pack, attempted)) {
            fail(id, plan, error);
            return;
        }
        // An interrupted install can leave an extracted file missing or shorter than
        // its own directory declares, even when Play reports a location.
        attempted.add(pack);
        Log.w("WildDelivery", "Repairing " + error.getMessage());
        view.progress(view.text("Reparando recursos", "Repairing assets"), -1);
        play.removePack(pack).addOnSuccessListener(unused -> {
            if (generation == id) fetch(id, plan, Collections.singletonList(pack));
        }).addOnFailureListener(failure -> fail(id, plan, failure));
    }

    private void fail(int id, List<String> plan, Exception error) {
        if (generation != id) return;
        stop();
        Log.w("WildDelivery", "Resource delivery failed", error);
        view.action(view.text("No se pudieron preparar los recursos. Comprueba Google Play y la red.",
                        "Could not load the assets. Check Google Play and your connection."),
                view.text("Reintentar", "Retry"), () -> load(plan));
    }
}

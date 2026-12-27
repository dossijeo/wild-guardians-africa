package game.wild;

import android.app.Activity;
import android.util.Log;

import com.google.android.play.core.assetpacks.AssetLocation;
import com.google.android.play.core.assetpacks.AssetPackManager;
import com.google.android.play.core.assetpacks.AssetPackManagerFactory;
import com.google.android.play.core.assetpacks.AssetPackState;
import com.google.android.play.core.assetpacks.AssetPackStateUpdateListener;
import com.google.android.play.core.assetpacks.AssetPackStates;
import com.google.android.play.core.assetpacks.model.AssetPackStatus;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class PackDelivery {
    interface View {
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
        stop();
        int id = generation;
        view.progress("Comprobando recursos", -1);
        io.execute(() -> {
            List<String> installed = new ArrayList<>();
            for (String name : plan) {
                if (play.getPackLocation(name) != null) installed.add(name);
            }
            List<String> missing = DeliveryPlan.missing(plan, installed);
            activity.runOnUiThread(() -> {
                if (generation != id) return;
                if (missing.isEmpty()) open(plan);
                else query(id, plan, missing);
            });
        });
    }

    private void query(int id, List<String> plan, List<String> missing) {
        play.getPackStates(missing).addOnSuccessListener(result -> {
            if (id != generation) return;
            List<String> absent = new ArrayList<>();
            long bytes = 0;
            for (String name : missing) {
                AssetPackState pack = result.packStates().get(name);
                if (pack == null) {
                    fail(id, plan, new IOException("Missing response for " + name));
                    return;
                }
                switch (pack.status()) {
                    case AssetPackStatus.NOT_INSTALLED:
                    case AssetPackStatus.UNKNOWN:
                    case AssetPackStatus.CANCELED:
                    case AssetPackStatus.FAILED:
                        absent.add(name);
                        bytes += pack.totalBytesToDownload();
                        break;
                }
            }
            if (absent.isEmpty()) watch(id, plan, missing, Collections.emptyList());
            else view.action(activity.getString(R.string.download, absent.size(), bytes / 1e6),
                    "Descargar", () -> watch(id, plan, missing, absent));
        }).addOnFailureListener(error -> fail(id, plan, error));
    }

    private void watch(int id, List<String> plan, List<String> missing, List<String> absent) {
        if (generation != id || listener != null) return;
        view.progress("Preparando descarga", -1);
        listener = pack -> {
            if (generation != id || !missing.contains(pack.name())) return;
            states.put(pack.name(), pack);
            update(id, plan, missing);
        };
        play.registerListener(listener);
        if (absent.isEmpty()) refresh(id, plan, missing);
        else play.fetch(absent).addOnSuccessListener(result -> {
            if (id == generation) {
                merge(id, plan, missing, result);
                if (id == generation && absent.size() != missing.size()) refresh(id, plan, missing);
            }
        }).addOnFailureListener(error -> fail(id, plan, error));
    }

    private void refresh(int id, List<String> plan, List<String> missing) {
        play.getPackStates(missing).addOnSuccessListener(result -> merge(id, plan, missing, result))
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
        long bytes = 0, total = 0;
        for (AssetPackState pack : states.values()) {
            switch (pack.status()) {
                case AssetPackStatus.COMPLETED:
                    complete++;
                    break;
                case AssetPackStatus.REQUIRES_USER_CONFIRMATION:
                case AssetPackStatus.WAITING_FOR_WIFI:
                    view.action("Google Play necesita tu permiso para continuar", "Continuar", () -> {
                        if (generation != id) return;
                        view.progress("Esperando a Google Play", -1);
                        play.showConfirmationDialog(activity).addOnSuccessListener(result -> {
                            if (generation == id) load(plan);
                        }).addOnFailureListener(error -> fail(id, plan, error));
                    });
                    return;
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
        if (complete == missing.size()) open(plan);
        else if (bytes < total) {
            int pct = (int) (bytes * 100 / total);
            view.progress("Descargando recursos   " + pct + "%", pct);
        } else view.progress("Instalando paquetes   " + complete + " / " + missing.size(), -1);
    }

    private void open(List<String> plan) {
        stop();
        int id = generation;
        view.progress("Verificando archivos", -1);
        io.execute(() -> {
            try {
                Map<String, Region> files = new LinkedHashMap<>();
                for (String pack : plan) {
                    for (String key : DeliveryPlan.PACKS.get(pack)) {
                        AssetLocation asset = play.getAssetLocation(pack, key);
                        if (asset == null) throw new IOException("Missing " + key);
                        Region region = new Region(asset.path(), asset.offset(), asset.size());
                        if (key.endsWith(".wrs")) region.members();
                        files.put(key, region);
                    }
                }
                activity.runOnUiThread(() -> {
                    if (generation == id) view.ready(Collections.unmodifiableMap(files));
                });
            } catch (IOException error) {
                activity.runOnUiThread(() -> fail(id, plan, error));
            }
        });
    }

    private void fail(int id, List<String> plan, Exception error) {
        if (generation != id) return;
        stop();
        Log.w("WildDelivery", "Resource delivery failed", error);
        view.action("No se pudieron preparar los recursos. Comprueba Google Play y la red.",
                "Reintentar", () -> load(plan));
    }
}

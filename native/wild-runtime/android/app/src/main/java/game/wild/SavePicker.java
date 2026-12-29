package game.wild;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// A temporary copy gives native validation a seekable input even for document
// providers backed by pipes. Only the system-selected document is opened.
final class SavePicker {
    static final int REQUEST = 0x5747;
    private static final int LIMIT = 64 * 1024 * 1024;
    private final Activity owner;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private File staged;
    private String result;
    private boolean closed;

    SavePicker(Activity owner) { this.owner = owner; }

    void choose() {
        owner.runOnUiThread(() -> {
            if (owner.isDestroyed() || owner.isFinishing()) return;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                owner.startActivityForResult(intent, REQUEST);
            } catch (RuntimeException unavailable) {
                complete(null, "!");
            }
        });
    }

    void receive(int code, Intent intent) {
        if (code != Activity.RESULT_OK || intent == null) {
            complete(null, "");
            return;
        }
        Uri uri = intent.getData();
        if (uri == null || !"content".equals(uri.getScheme())) {
            complete(null, "!");
            return;
        }
        worker.execute(() -> {
            File file = null;
            try {
                file = File.createTempFile("wild-import-", ".json", owner.getCacheDir());
                try (InputStream input = owner.getContentResolver().openInputStream(uri);
                     FileOutputStream out = new FileOutputStream(file)) {
                    if (input == null) throw new IOException("No stream");
                    byte[] buffer = new byte[32768];
                    int remaining = LIMIT;
                    for (int n; (n = input.read(buffer)) != -1;) {
                        if (n > remaining || Thread.currentThread().isInterrupted())
                            throw new IOException("Invalid or cancelled input");
                        out.write(buffer, 0, n);
                        remaining -= n;
                    }
                }
                complete(file, file.getAbsolutePath());
            } catch (IOException | RuntimeException error) {
                discard(file);
                complete(null, "!");
            }
        });
    }

    private static void discard(File file) {
        if (file != null && !file.delete() && file.exists())
            Log.w("WildCampaign", "Could not remove temporary import");
    }

    private synchronized void complete(File file, String status) {
        if (closed) {
            discard(file);
            return;
        }
        staged = file;
        result = status;
    }

    synchronized String poll() {
        String status = result;
        result = null;
        return status;
    }

    synchronized void release() {
        discard(staged);
        staged = null;
    }

    synchronized void destroy() {
        closed = true;
        worker.shutdownNow();
        release();
    }
}

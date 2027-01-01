package game.wild;

import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.VideoView;
import com.google.android.play.core.assetpacks.AssetPackManagerFactory;
import org.libsdl.app.SDLActivity;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;

// SDL owns the menu, input and world. Java only supplies Android delivery and playback.
public final class LauncherActivity extends SDLActivity implements PackDelivery.View {
    private boolean loadedTouchRuntime;
    @Override public void loadLibraries() {
        super.loadLibraries();
        loadedTouchRuntime = true;
    }

    private static native boolean markTouchPacket(boolean begin);

    @Override public boolean dispatchTouchEvent(android.view.MotionEvent e) {
        if (!loadedTouchRuntime || e.getActionMasked() != android.view.MotionEvent.ACTION_MOVE ||
                e.getPointerCount() != 2 || !markTouchPacket(true))
            return super.dispatchTouchEvent(e);
        try {
            return super.dispatchTouchEvent(e);
        } finally {
            markTouchPacket(false);
        }
    }

    private static final int GOLD = 0xfff6c875;
    private static final int INK = 0xff151611;
    private final ConcurrentLinkedQueue<String[]> events = new ConcurrentLinkedQueue<>();
    private final SavePicker picker = new SavePicker(this);
    private PackDelivery delivery;
    private FrameLayout cover;
    private LinearLayout panel;
    private VideoView video;
    private TextView message;
    private ProgressBar bar;
    private Button action, skip;
    private boolean loading, ended, sound, stopped, english;
    private int position, biome, culture, act;

    private static String[] locations(Map<String, Region> files) {
        ArrayList<String> args = new ArrayList<>();
        if (Log.isLoggable("WildCampaign", Log.DEBUG)) {
            args.add("--session-trace");
            if (Log.isLoggable("WildTextureRGBA", Log.DEBUG)) args.add("--test-rgba");
        }
        for (Map.Entry<String, Region> file : files.entrySet()) {
            Region region = file.getValue();
            Collections.addAll(args, "--asset", file.getKey(), region.path,
                    Long.toString(region.offset), Long.toString(region.length));
        }
        return args.toArray(new String[0]);
    }

    @Override protected String[] getArguments() {
        try {
            return locations(PackDelivery.resolve(AssetPackManagerFactory.getInstance(this),
                    DeliveryPlan.request()));
        } catch (IOException error) {
            Log.e("WildDelivery", "Installation incomplete", error);
            return new String[0];
        }
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        delivery = new PackDelivery(this, this);
        cover = new FrameLayout(this);
        cover.setBackgroundColor(Color.BLACK);
        cover.setClickable(true);
        cover.setVisibility(View.GONE);
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_HORIZONTAL);
        panel.setBackgroundColor(0xd9151611);
        panel.setPadding(dp(36), dp(8), dp(36), dp(16));
        cover.addView(panel, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        message = new TextView(this);
        message.setTextColor(Color.WHITE);
        message.setTextSize(15);
        message.setGravity(Gravity.CENTER);
        panel.addView(message);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(ColorStateList.valueOf(GOLD));
        bar.setIndeterminateTintList(ColorStateList.valueOf(GOLD));
        panel.addView(bar, new LinearLayout.LayoutParams(-1, dp(10)));
        action = button();
        panel.addView(action);
        skip = button();
        skip.setOnClickListener(v -> endOpening());
        FrameLayout.LayoutParams corner = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END);
        corner.setMargins(dp(36), dp(16), dp(36), dp(16));
        cover.addView(skip, corner);
        addContentView(cover, new FrameLayout.LayoutParams(-1, -1));
        // The opening overlay disappears while the player watches the world.
        // Keep the screen awake for the lifetime of the visible content.
        findViewById(android.R.id.content).setKeepScreenOn(true);
    }

    private Button button() {
        Button b = new Button(this);
        b.setTextColor(INK);
        b.setBackgroundTintList(ColorStateList.valueOf(GOLD));
        b.setAllCaps(false);
        b.setVisibility(View.GONE);
        return b;
    }

    // Read once per campaign from the SDL thread.
    private float displayDensity() {
        return getResources().getDisplayMetrics().density;
    }

    private int dp(int value) {
        return Math.round(value * displayDensity());
    }

    // SDL has mounted the menu and started its music. Give the first frames priority.
    private final Runnable warmMenu = () -> {
        if (!loading && !stopped && !isFinishing() && !isDestroyed()) delivery.preload();
    };

    private void menuReady() {
        runOnUiThread(() -> {
            if (cover != null && !isDestroyed()) cover.postDelayed(warmMenu, 600);
        });
    }

    // Called on SDLThread. Resuming a slot must never replay the opening.
    private void beginOpening(int selectedBiome, int selectedCulture, boolean audio, boolean fresh,
                              int film, boolean inEnglish) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            cover.removeCallbacks(warmMenu);
            events.clear();
            english = inEnglish;
            skip.setText(text("Omitir", "Skip"));
            biome = selectedBiome;
            culture = selectedCulture;
            act = film;
            sound = audio;
            position = 0;
            ended = !fresh;
            panel.setVisibility(ended ? View.VISIBLE : View.GONE);
            if (ended) events.offer(new String[0]);
            loading = true;
            cover.setVisibility(View.VISIBLE);
            if (!stopped) prepare();
        });
    }

    private void pickSave() { picker.choose(); }
    private String importResult() { return picker.poll(); }
    private void releaseImport() { picker.release(); }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == SavePicker.REQUEST) picker.receive(resultCode, data);
        else super.onActivityResult(requestCode, resultCode, data);
    }

    private String[] nextEvent() { return events.poll(); }

    private void prepare() {
        delivery.load(biome < 0 && act == 0 ? DeliveryPlan.request("labs")
                : act > 0 ? DeliveryPlan.film(act, biome, culture, sound)
                : DeliveryPlan.campaign(biome, culture, sound));
        if (ended) return;
        VideoView player = new VideoView(this);
        video = player;
        player.setZOrderMediaOverlay(true);
        player.setOnPreparedListener(mp -> {
            if (video != player) return;
            if (!sound) mp.setVolume(0, 0);
            skip.setVisibility(View.VISIBLE);
        });
        player.setOnCompletionListener(mp -> { if (video == player) endOpening(); });
        player.setOnErrorListener((mp, what, extra) -> {
            if (video == player) endOpening();
            return true;
        });
        cover.addView(player, 0, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        player.setVideoURI(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.opening));
        if (position > 0) player.seekTo(position);
        player.start();
    }

    private void stopVideo() {
        skip.setVisibility(View.GONE);
        if (video == null) return;
        VideoView old = video;
        video = null;
        old.stopPlayback();
        cover.removeView(old);
    }

    private void endOpening() {
        if (ended) return;
        ended = true;
        stopVideo();
        panel.setVisibility(View.VISIBLE);
        events.offer(new String[0]);
    }

    // SDL calls this after submitting the first world frame, or on Back.
    private void closeOpening() {
        runOnUiThread(() -> {
            loading = false;
            delivery.stop();
            stopVideo();
            events.clear();
            cover.setVisibility(View.GONE);
        });
    }

    @Override protected void onStart() {
        super.onStart();
        stopped = false;
        if (loading) prepare();
    }

    @Override protected void onStop() {
        stopped = true;
        cover.removeCallbacks(warmMenu);
        delivery.stop();
        if (video != null) position = Math.max(position, video.getCurrentPosition());
        stopVideo();
        super.onStop();
    }

    @Override protected void onDestroy() {
        picker.destroy();
        if (delivery != null) delivery.close();
        super.onDestroy();
    }

    @Override public String text(String es, String en) { return english ? en : es; }

    @Override public void progress(String text, int percent) {
        message.setText(text);
        action.setVisibility(View.GONE);
        bar.setVisibility(View.VISIBLE);
        bar.setIndeterminate(percent < 0);
        if (percent >= 0) bar.setProgress(percent);
        // Keep ordinary progress behind the film. Skip and completion
        // reveal the latest status if the first world frame is not ready.
        panel.setVisibility(ended ? View.VISIBLE : View.GONE);
    }

    @Override public void action(String text, String button, Runnable callback) {
        message.setText(text);
        panel.setVisibility(View.VISIBLE);
        bar.setVisibility(View.GONE);
        action.setText(button);
        action.setVisibility(View.VISIBLE);
        action.setOnClickListener(v -> {
            action.setVisibility(View.GONE);
            callback.run();
        });
    }

    @Override public void ready(Map<String, Region> files) {
        progress(biome < 0 ? text("Preparando la biblioteca…", "Preparing the library…")
                : text("Preparando el mundo…", "Preparing the world…"), -1);
        events.offer(locations(files));
    }
}

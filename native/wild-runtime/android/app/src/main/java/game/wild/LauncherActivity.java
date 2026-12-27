package game.wild;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.VideoView;

import java.util.List;
import java.util.Map;

public final class LauncherActivity extends Activity implements PackDelivery.View {
    private static final int GOLD = 0xfff6c875;
    private static final int INK = 0xff151611;
    private PackDelivery delivery;
    private VideoView video;
    private TextView message;
    private ProgressBar bar;
    private Button action;
    private boolean finished;
    private int position;
    private int scene;
    private Map<String, Region> resources;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            position = state.getInt("position");
            finished = state.getBoolean("finished");
            scene = state.getInt("scene");
        }
        delivery = new PackDelivery(this, this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        video = new VideoView(this);
        root.addView(video, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_HORIZONTAL);
        panel.setBackgroundColor(0xd9151611);
        panel.setPadding(dp(24), dp(12), dp(24), dp(12));
        root.addView(panel, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        panel.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(dp(24) + insets.getSystemWindowInsetLeft(), dp(12),
                    dp(24) + insets.getSystemWindowInsetRight(), dp(12) + insets.getSystemWindowInsetBottom());
            return insets;
        });
        TextView title = new TextView(this);
        title.setText("WILD GUARDIANS    /    AFRICA");
        title.setLetterSpacing(0.16f);
        title.setTextColor(GOLD);
        title.setTextSize(13);
        panel.addView(title);
        message = new TextView(this);
        message.setTextColor(Color.WHITE);
        message.setTextSize(16);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0, dp(6), 0, dp(6));
        panel.addView(message);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(ColorStateList.valueOf(GOLD));
        bar.setIndeterminateTintList(ColorStateList.valueOf(GOLD));
        panel.addView(bar, new LinearLayout.LayoutParams(-1, dp(10)));
        action = new Button(this);
        action.setTextColor(INK);
        action.setBackgroundTintList(ColorStateList.valueOf(GOLD));
        action.setAllCaps(false);
        action.setVisibility(View.GONE);
        panel.addView(action);
        setContentView(root);
        video.setOnCompletionListener(mp -> endOpening());
        video.setOnErrorListener((mp, what, extra) -> {
            endOpening();
            return true;
        });
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void endOpening() {
        finished = true;
        video.stopPlayback();
        video.setVisibility(View.GONE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void prepare() {
        List<String> plan;
        if (scene == 0) plan = DeliveryPlan.request();
        else if (scene == 1) plan = DeliveryPlan.firstCampaign();
        else plan = DeliveryPlan.request("film_02");
        delivery.load(plan);
    }

    @Override protected void onStart() {
        super.onStart();
        if (!finished) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            video.setVideoURI(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.opening));
            if (position > 0) video.seekTo(position);
            video.start();
        } else video.setVisibility(View.GONE);
        prepare();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putInt("position", Math.max(position, video.getCurrentPosition()));
        state.putBoolean("finished", finished);
        state.putInt("scene", scene);
        super.onSaveInstanceState(state);
    }

    @Override protected void onStop() {
        delivery.stop();
        resources = null;
        position = Math.max(position, video.getCurrentPosition());
        video.stopPlayback();
        super.onStop();
    }

    @Override protected void onDestroy() {
        delivery.close();
        super.onDestroy();
    }

    @Override public void progress(String text, int percent) {
        message.setText(text);
        action.setVisibility(View.GONE);
        bar.setVisibility(View.VISIBLE);
        bar.setIndeterminate(percent < 0);
        if (percent >= 0) bar.setProgress(percent);
    }

    @Override public void action(String text, String button, Runnable callback) {
        message.setText(text);
        bar.setVisibility(View.GONE);
        action.setText(button);
        action.setVisibility(View.VISIBLE);
        action.setOnClickListener(v -> {
            action.setVisibility(View.GONE);
            callback.run();
        });
    }

    @Override public void ready(Map<String, Region> assets) {
        // Android engine entry point. Until the native port is available this
        // build lets QA switch scenes to verify reuse and incremental delivery.
        resources = assets;
        String label = scene == 0 ? "Menú" : scene == 1 ? "Campaña" : "Acto 2";
        String next = scene == 0 ? "Preparar campaña" : scene == 1 ? "Preparar acto 2" : "Volver al menú";
        action(label + "  ·  " + resources.size() + " recursos listos",
                next, () -> {
                    scene = (scene + 1) % 3;
                    prepare();
                });
    }
}

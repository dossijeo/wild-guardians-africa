package game.wild;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

// Single allowlist shared by the staging tool and the Android launcher.
// Keys are Play pack names. Values preserve case-sensitive logical paths.
public final class DeliveryPlan {
    public static final Map<String, List<String>> PACKS;
    static {
        Map<String, List<String>> packs = new LinkedHashMap<>();
        packs.put("foundation", files("wild-ui.wgu", "wild-menu.wgn", "loading/audio.wrs",
                "loading/maize-morph.wgm", "loading/mesa.rgba", "loading/soil.rgba"));
        packs.put("campaign", files("ambient/audio.wrs", "defense/audio.wrs",
                "motion-packs/recovery.json", "motion-packs/recovery.bin",
                "gameplay-music/index.json", "gameplay-music/cortes.json",
                "world/environment-day.rgba", "world/environment-night.rgba",
                "world/sky-day.rgba", "world/sky-night.rgba", "world/water-slope.rgba"));
        packs.put("tutorial", files("tutorial/audio.wrs", "tutorial/gestures.json",
                "tutorial/guardian-tracks.json", "tutorial/index.json"));
        packs.put("labs", files("wild-labs.wgl", "world/geometry/wild-labs.wvg"));
        packs.put("cinema", files("media/audio.wrs", "media/timeline.wgm"));
        packs.put("score_a", files("gameplay-music/a.wrs", "gameplay-music/audio/A.wrs"));
        packs.put("score_b", files("gameplay-music/b.wrs", "gameplay-music/audio/B.wrs"));
        for (int i = 0; i < 6; i++) packs.put("biome" + i, files("world/biome" + i + ".wrs"));
        for (int i = 0; i < 5; i++) packs.put("culture" + i, files("world/village" + i + ".wrs"));
        for (String actor : files("guardian", "youngFemale", "youngMale", "olderFemale",
                "olderMale", "buffalo", "hyena", "lion", "rhino", "warthog")) {
            packs.put("actor_" + actor.toLowerCase(Locale.ROOT), files("world/actors/" + actor + ".wrs"));
        }
        for (int i = 1; i <= 10; i++) {
            String id = i < 10 ? "0" + i : Integer.toString(i);
            packs.put("film_" + id, files("media/act" + id + ".wrs"));
        }
        PACKS = Collections.unmodifiableMap(packs);
    }

    private static List<String> files(String... paths) {
        return Collections.unmodifiableList(Arrays.asList(paths));
    }

    public static List<String> request(String... names) {
        Set<String> selected = new LinkedHashSet<>();
        selected.add("foundation");
        for (String name : names) {
            if (!PACKS.containsKey(name)) throw new IllegalArgumentException(name);
            if (name.startsWith("film_")) selected.add("cinema");
            if (name.startsWith("biome") || name.startsWith("culture")
                    || name.startsWith("score_")) selected.add("campaign");
            selected.add(name);
        }
        return Collections.unmodifiableList(new ArrayList<>(selected));
    }

    public static List<String> firstCampaign() {
        return request("tutorial", "biome0", "culture0", "actor_guardian", "actor_youngfemale",
                "actor_youngmale", "actor_olderfemale", "actor_oldermale", "score_a", "film_01");
    }

    public static List<String> missing(List<String> requested, Collection<String> installed) {
        List<String> result = new ArrayList<>(requested);
        result.removeAll(installed);
        return result;
    }

    private DeliveryPlan() {}
}

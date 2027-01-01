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
                "media/audio.wrs", "media/timeline.wgm",
                "licenses/ga.txt", "licenses/banga.txt", "licenses/bangaAuthors.txt"));
        packs.put("campaign", files("ambient/audio.wrs", "defense/audio.wrs",
                "loading/maize-morph.wgm", "loading/soil.rgba", "loading/mesa.rgba",
                "motion-packs/recovery.json", "motion-packs/recovery.bin",
                "gameplay-music/index.json", "gameplay-music/cortes.json",
                "world/environment-day.rgba", "world/environment-night.rgba",
                "world/sky-day.rgba", "world/sky-night.rgba", "world/water-slope.rgba"));
        packs.put("tutorial", files("tutorial/audio.wrs", "tutorial/gestures.json",
                "tutorial/guardian-tracks.json", "tutorial/index.json"));
        packs.put("labs", files("wild-labs.wgl", "world/geometry/wild-labs.wvg"));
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
            if (name.startsWith("biome") || name.startsWith("culture")) selected.add("labs");
            if (name.startsWith("biome") || name.startsWith("culture")
                    || name.startsWith("score_")) selected.add("campaign");
            selected.add(name);
        }
        return Collections.unmodifiableList(new ArrayList<>(selected));
    }

    // Shared by every new campaign and saved slot, regardless of site or sound.
    static List<String> preload() {
        return request("campaign", "labs", "actor_guardian", "actor_youngmale",
                "actor_youngfemale", "actor_oldermale", "actor_olderfemale");
    }

    public static List<String> campaign(int biome, int culture, boolean music) {
        List<String> packs = new ArrayList<>(files("tutorial", "biome" + biome, "culture" + culture));
        for (String name : PACKS.keySet()) if (name.startsWith("actor_")) packs.add(name);
        // The two banks alternate at dawn. Avoid interrupting play at that boundary.
        if (music) Collections.addAll(packs, "score_a", "score_b");
        return request(packs.toArray(new String[0]));
    }

    public static List<String> film(int act, int biome, int culture, boolean music) {
        if (act < 1 || act > 10) throw new IllegalArgumentException("Invalid act");
        List<String> selected = new ArrayList<>(biome < 0 ? request() : campaign(biome, culture, music));
        selected.add(String.format(Locale.ROOT, "film_%02d", act));
        return Collections.unmodifiableList(selected);
    }

    public static List<String> missing(List<String> requested, Collection<String> installed) {
        List<String> result = new ArrayList<>(requested);
        // The installer supplies this split. It must never enter a Play fetch.
        result.remove("foundation");
        result.removeAll(installed);
        return result;
    }

    // A movie requested from a live scene shares the mounted campaign
    // packs. Only its new chapter can be replaced while the scene is open.
    static boolean canRepair(List<String> plan, String pack, Collection<String> attempted) {
        if ("foundation".equals(pack) || !plan.contains(pack) || attempted.contains(pack)) return false;
        for (String name : plan) if (name.startsWith("film_")) return name.equals(pack);
        return true;
    }

    private DeliveryPlan() {}
}

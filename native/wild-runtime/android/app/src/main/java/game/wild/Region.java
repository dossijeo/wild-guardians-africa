package game.wild;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

// A PAD asset can be a slice of a larger APK. Resolve again on each launch.
// The native reader can consume path + absolute byte offset + length directly.
public final class Region {
    private static final Pattern NAME = Pattern.compile("[a-zA-Z0-9_][a-zA-Z0-9_.-]*");
    public final String path;
    public final long offset;
    public final long length;

    public Region(String path, long offset, long length) throws IOException {
        long size = new File(path).length();
        check(offset >= 0 && length > 0 && offset <= size && length <= size - offset);
        this.path = path;
        this.offset = offset;
        this.length = length;
    }

    private Region(Region parent, long start, long size) {
        path = parent.path;
        offset = parent.offset + start;
        length = size;
    }

    static final class Invalid extends IOException {
        Invalid() { super("Invalid asset region or WRS directory"); }
    }

    private static void check(boolean ok) throws IOException {
        if (!ok) throw new Invalid();
    }

    private static ByteBuffer read(FileChannel channel, long start, int count) throws IOException {
        ByteBuffer b = ByteBuffer.allocate(count).order(ByteOrder.LITTLE_ENDIAN);
        while (b.hasRemaining()) check(channel.read(b, start + b.position()) > 0);
        b.flip();
        return b;
    }

    public ByteBuffer read(long start, int size) throws IOException {
        check(start >= 0 && size >= 0 && start <= length && size <= length - start);
        try (RandomAccessFile file = new RandomAccessFile(path, "r")) {
            return read(file.getChannel(), offset + start, size);
        }
    }

    // Same bounds, ordering and padding as resources/archive.h. Only the
    // directory is read. Members stay in place, including nested APK slices.
    public Map<String, Region> members() throws IOException {
        ByteBuffer h = read(0, 24);
        check(h.getInt() == 0x31535257);
        int count = h.getInt(), end = h.getInt();
        check(h.getInt() == 0 && h.getLong() == length && length <= 9007199254740991L);
        check(count > 0 && count <= 65535 && end >= 24 + count * 18 && end <= 24 + count * 144);
        ByteBuffer index = read(24, end - 24);
        Map<String, Region> entries = new LinkedHashMap<>();
        Set<String> seen = new HashSet<>();
        long last = end;
        String previous = "";
        for (int i = 0; i < count; i++) {
            check(index.remaining() >= 17);
            long start = index.getLong(), span = index.getLong();
            int n = index.get() & 255;
            check(n > 0 && n <= 127 && n <= index.remaining());
            check(start == ((last + 63) & ~63L) && start <= length && span > 0 && span <= length - start);
            byte[] raw = new byte[n];
            index.get(raw);
            String key = new String(raw, StandardCharsets.US_ASCII);
            check(NAME.matcher(key).matches() && previous.compareTo(key) < 0
                    && seen.add(key.toLowerCase(Locale.ROOT)));
            entries.put(key, new Region(this, start, span));
            previous = key;
            last = start + span;
        }
        check(last == length && !index.hasRemaining());
        return entries;
    }
}

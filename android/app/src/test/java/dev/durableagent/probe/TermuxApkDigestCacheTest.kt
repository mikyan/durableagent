package dev.durableagent.probe

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** The cache may skip re-reading only the exact same installed file. */
class TermuxApkDigestCacheTest {
    private fun apk(bytes: String): File = Files.createTempFile("termux", ".apk").toFile().apply { writeText(bytes); deleteOnExit() }

    @Test fun unchangedInstallIsHashedOnce() {
        var reads = 0
        val cache = TermuxApkDigestCache { reads++; TermuxApkDigestCache.sha256(it) }
        val file = apk("termux-bytes")
        val first = cache.digest(file, 10)
        assertEquals(first, cache.digest(file, 10))
        assertEquals(1, reads)
        assertEquals(TermuxApkDigestCache.sha256(file), first)
    }

    @Test fun packageUpdateOrChangedBytesForceARehash() {
        var reads = 0
        val cache = TermuxApkDigestCache { reads++; TermuxApkDigestCache.sha256(it) }
        val file = apk("old")
        val old = cache.digest(file, 10)
        cache.digest(file, 11)
        assertEquals(2, reads)
        file.writeText("new-longer-content"); file.setLastModified(file.lastModified() + 5000)
        val updated = cache.digest(file, 11)
        assertEquals(3, reads)
        assertNotEquals(old, updated)
        assertEquals(TermuxApkDigestCache.sha256(file), updated)
    }

    @Test fun aFileChangingDuringTheReadIsNotCached() {
        val file = apk("racing")
        var reads = 0
        val cache = TermuxApkDigestCache { reads++; val value = TermuxApkDigestCache.sha256(it); if (reads == 1) { it.writeText("changed-while-reading"); it.setLastModified(it.lastModified() + 5000) }; value }
        cache.digest(file, 1)
        cache.digest(file, 1)
        assertEquals(2, reads)
        cache.digest(file, 1)
        assertEquals(2, reads)
    }

    @Test fun anotherPathIsNeverServedFromTheCache() {
        var reads = 0
        val cache = TermuxApkDigestCache { reads++; TermuxApkDigestCache.sha256(it) }
        val a = apk("same"); val b = apk("same")
        cache.digest(a, 1); cache.digest(b, 1)
        assertEquals(2, reads)
    }
}

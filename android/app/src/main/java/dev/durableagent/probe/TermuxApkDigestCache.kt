package dev.durableagent.probe

import java.io.File
import java.security.MessageDigest

/**
 * Remembers the SHA-256 of the installed Termux APK for the exact installed file.
 *
 * Every native execution request checks the Termux source before waking or
 * reaching the executor. Re-hashing a 30–110 MB APK each time consumed a large
 * and variable share of the 10 s readiness and 30 s request budgets on real
 * phones, especially right after boot or under thermal throttling. The cache is
 * bound to the path, byte length, modification time and Android's
 * `lastUpdateTime`; any reinstall or update changes at least one of them and
 * forces a full re-hash. It never stores trust decisions, only the digest.
 */
class TermuxApkDigestCache(private val hasher: (File) -> String = ::sha256) {
    private data class Key(val path: String, val length: Long, val modified: Long, val packageUpdated: Long)
    private var key: Key? = null
    private var digest: String? = null

    @Synchronized
    fun digest(apk: File, packageUpdated: Long): String {
        val before = Key(apk.absolutePath, apk.length(), apk.lastModified(), packageUpdated)
        if (before == key) digest?.let { return it }
        val value = hasher(apk)
        // Only cache when the file did not change while it was being read.
        val after = Key(apk.absolutePath, apk.length(), apk.lastModified(), packageUpdated)
        if (before == after && before.length > 0) { key = before; digest = value } else { key = null; digest = null }
        return value
    }

    @Synchronized
    fun clear() { key = null; digest = null }

    companion object {
        val shared = TermuxApkDigestCache()

        fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(65536)
                while (true) { val count = input.read(buffer); if (count < 0) break; digest.update(buffer, 0, count) }
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }
    }
}

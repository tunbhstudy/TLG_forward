/**
 * Foreground Service giữ tiến trình Node.js (libnode.so + main.js) chạy bền bỉ dưới nền Android
 * bằng thông báo cố định và trích xuất tệp main.js từ assets sang bộ nhớ nội bộ.
 */
package com.tgzalorelay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import java.io.File

/**
 * Dịch vụ chạy nền khởi chạy Node.js runtime với tệp assets/nodejs-project/main.js.
 */
class RelayForegroundService : Service() {

    companion object {
        private const val CHANNEL_ID = "tg_zalo_relay_channel"
        private const val NOTIF_ID = 1001
        @Volatile
        private var nodeStarted = false

        init {
            System.loadLibrary("node")
            System.loadLibrary("native-lib")
        }
    }

    /**
     * Tạo kênh thông báo Foreground và khởi động luồng Node.js nếu chưa chạy.
     */
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIF_ID, buildNotification())
        if (!nodeStarted) {
            nodeStarted = true
            Thread {
                val mainJs = extractMainJs()
                startNodeWithArguments(
                    arrayOf("node", mainJs.absolutePath),
                    filesDir.absolutePath
                )
            }.start()
        }
        return START_STICKY
    }

    /**
     * Không hỗ trợ bind trực tiếp; giao tiếp qua HTTP/WebSocket cục bộ cổng 3456.
     */
    override fun onBind(intent: Intent?): IBinder? = null

    /**
     * Khởi tạo Notification bắt buộc cho Android Foreground Service.
     */
    private fun buildNotification(): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "TG Zalo Relay Service",
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("TG → TG & Zalo Relay")
            .setContentText("Đang chạy nền tại http://127.0.0.1:3456")
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .build()
    }

    /**
     * Giải nén main.js từ APK assets sang thư mục filesDir của ứng dụng để Node.js thực thi.
     */
    private fun extractMainJs(): File {
        val dir = File(filesDir, "nodejs-project")
        if (!dir.exists()) dir.mkdirs()
        val outFile = File(dir, "main.js")
        assets.open("nodejs-project/main.js").use { input ->
            outFile.outputStream().use { output ->
                input.copyTo(output)
            }
        }
        return outFile
    }

    private external fun startNodeWithArguments(arguments: Array<String>, workDir: String): Int
}

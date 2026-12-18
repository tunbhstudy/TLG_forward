/**
 * Màn hình chính Android: khởi động RelayForegroundService chạy Node.js nền
 * và hiển thị trực tiếp Web UI cục bộ (http://127.0.0.1:3456) trong WebView.
 */
package com.tgzalorelay

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * Activity chính chứa WebView kết nối tới server cục bộ của tiến trình Node.js nhúng.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    /**
     * Khởi tạo ForegroundService và nạp giao diện quản trị vào WebView.
     */
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Khởi chạy dịch vụ nền để giữ Node.js hoạt động khi tắt màn hình
        val serviceIntent = Intent(this, RelayForegroundService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent)
        } else {
            startService(serviceIntent)
        }

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
        }
        setContentView(webView)

        // Chờ 1.5s để Node.js mở cổng 3456 rồi tải trang quản trị
        Handler(Looper.getMainLooper()).postDelayed({
            webView.loadUrl("http://127.0.0.1:3456")
        }, 1500)
    }
}

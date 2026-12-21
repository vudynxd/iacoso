# Keep JavascriptInterface bridge methods for blob/data URL downloads
-keepclassmembers class com.cottaneumaticos.stockapp.MainActivity$CottaDownloadBridge {
    @android.webkit.JavascriptInterface <methods>;
}

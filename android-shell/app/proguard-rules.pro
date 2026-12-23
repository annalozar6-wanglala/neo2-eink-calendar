# Keep NeoBridge JS interface methods intact
-keepclassmembers class com.neo2calendar.shell.NeoBridge {
    @android.webkit.JavascriptInterface <methods>;
}

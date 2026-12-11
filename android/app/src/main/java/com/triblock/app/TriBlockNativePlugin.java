package com.triblock.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "TriBlockNative")
public class TriBlockNativePlugin extends Plugin {

    private static final String PENDING_EXPORT_FILE = "triblock_pending_export.bin";

    private File getPendingExportFile() {
        return new File(getContext().getCacheDir(), PENDING_EXPORT_FILE);
    }

    private void cleanupPendingExportFile() {
        try {
            File file = getPendingExportFile();
            if (file.exists()) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        } catch (Exception ignored) {
            // ignore cleanup errors
        }
    }

    @Override
    protected Bundle saveInstanceState() {
        // 仅保存极小空 Bundle，避免大容量文件内容进入 onSaveInstanceState 触发 TransactionTooLargeException
        return new Bundle();
    }

    @PluginMethod
    public void setSystemBarStyle(PluginCall call) {
        String colorHex = call.getString("color", "#ebebeb");
        boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", true));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                int bg = Color.parseColor(colorHex);
                View decorView = activity.getWindow().getDecorView();
                decorView.setBackgroundColor(bg);

                View contentView = activity.findViewById(android.R.id.content);
                if (contentView != null) {
                    contentView.setBackgroundColor(bg);
                }

                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(activity.getWindow(), decorView);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(darkIcons);
                    controller.setAppearanceLightNavigationBars(darkIcons);
                }
            } catch (Exception ignored) {
                // ignore invalid color
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data");
        boolean isBase64 = Boolean.TRUE.equals(call.getBoolean("isBase64", false));

        if (fileName == null || data == null) {
            call.reject("Missing fileName or data");
            return;
        }

        // 先将待导出字节写入私有缓存文件，并立刻从 PluginCall 移除大字符串，
        // 防止切往系统文件选择器时 Capacitor 将整份 Excel/JSON 塞进 onSaveInstanceState 导致进程崩溃退出
        try {
            byte[] bytes = isBase64
                ? Base64.decode(data, Base64.DEFAULT)
                : data.getBytes(StandardCharsets.UTF_8);
            File tempFile = getPendingExportFile();
            try (FileOutputStream fos = new FileOutputStream(tempFile, false)) {
                fos.write(bytes);
                fos.flush();
            }
            call.getData().remove("data");
        } catch (Exception e) {
            cleanupPendingExportFile();
            call.reject("Failed to prepare export file: " + e.getMessage());
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);

        try {
            startActivityForResult(call, intent, "handleSaveFileResult");
        } catch (ActivityNotFoundException e) {
            // 部分精简 ROM 若不识别特定 MIME，降级使用通用类型
            try {
                intent.setType("*/*");
                startActivityForResult(call, intent, "handleSaveFileResult");
            } catch (Exception ex) {
                cleanupPendingExportFile();
                call.reject("No file picker available: " + ex.getMessage());
            }
        } catch (Exception e) {
            cleanupPendingExportFile();
            call.reject("Failed to open file picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void handleSaveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            cleanupPendingExportFile();
            return;
        }

        try {
            if (
                result == null ||
                result.getResultCode() != Activity.RESULT_OK ||
                result.getData() == null ||
                result.getData().getData() == null
            ) {
                JSObject ret = new JSObject();
                ret.put("saved", false);
                call.resolve(ret);
                return;
            }

            File tempFile = getPendingExportFile();
            if (!tempFile.exists()) {
                call.reject("Export cache missing");
                return;
            }

            Uri uri = result.getData().getData();
            try (
                InputStream in = new FileInputStream(tempFile);
                OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")
            ) {
                if (out == null) {
                    call.reject("Unable to open output stream");
                    return;
                }
                byte[] buffer = new byte[16 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
                out.flush();

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("uri", uri.toString());
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to write file: " + e.getMessage());
            }
        } finally {
            cleanupPendingExportFile();
        }
    }
}

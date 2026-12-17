package com.galb.pasofacil;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.media.projection.MediaProjectionConfig;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.List;

@CapacitorPlugin(name = "ScreenCapture")
public class ScreenCapturePlugin extends Plugin {

    @PluginMethod
    public void checkOverlayPermission(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || Settings.canDrawOverlays(getContext());
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startFloatingCapture(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(getContext())) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("needsOverlayPermission", true);
            call.resolve(ret);
            return;
        }

        MediaProjectionManager mpm =
            (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (mpm == null) {
            call.reject("MediaProjection no disponible en este dispositivo.");
            return;
        }

        Intent captureIntent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            captureIntent = mpm.createScreenCaptureIntent(
                MediaProjectionConfig.createConfigForDefaultDisplay()
            );
        } else {
            captureIntent = mpm.createScreenCaptureIntent();
        }
        startActivityForResult(call, captureIntent, "handleMediaProjectionResult");
    }

    @ActivityCallback
    private void handleMediaProjectionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Intent serviceIntent = new Intent(getContext(), FloatingCaptureService.class);
        serviceIntent.putExtra(FloatingCaptureService.EXTRA_RESULT_CODE, result.getResultCode());
        serviceIntent.putExtra(FloatingCaptureService.EXTRA_RESULT_DATA, result.getData());
        ContextCompat.startForegroundService(getContext(), serviceIntent);

        if (getActivity() != null) {
            getActivity().moveTaskToBack(true);
        }

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void drainPendingCaptures(PluginCall call) {
        List<String> files = FloatingCaptureService.drainCapturedFiles();
        JSArray frames = new JSArray();

        for (String path : files) {
            File file = new File(path);
            if (!file.exists()) continue;

            try {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(path, opts);

                byte[] bytes = readAllBytes(file);
                String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);

                JSObject item = new JSObject();
                item.put("dataUrl", "data:image/jpeg;base64," + b64);
                item.put("width", Math.max(1, opts.outWidth));
                item.put("height", Math.max(1, opts.outHeight));
                item.put("label", "Android");
                frames.put(item);
            } catch (Exception ignored) {
            } finally {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        }

        JSObject ret = new JSObject();
        ret.put("frames", frames);
        call.resolve(ret);
    }

    private static byte[] readAllBytes(File file) throws Exception {
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        }
    }
}

package com.galb.pasofacil;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    private static final String SUBFOLDER = "GALB-PasoFacil";

    private static String sanitizeFilename(String raw, String fallback) {
        String base = raw == null ? "" : raw.trim();
        base = base.replaceAll("[/\\\\:*?\"<>|\\p{Cntrl}]+", "-");
        base = base.replaceAll("\\s+", " ").trim();
        base = base.replaceAll("^-+|-+$", "").trim();
        if (base.isEmpty()) {
            return fallback;
        }
        return base;
    }

    private static byte[] decodeBase64(String base64Data) {
        String cleaned = base64Data == null ? "" : base64Data.trim();
        int commaIdx = cleaned.indexOf(',');
        if (commaIdx >= 0 && cleaned.substring(0, commaIdx).contains("base64")) {
            cleaned = cleaned.substring(commaIdx + 1);
        }
        return Base64.decode(cleaned, Base64.DEFAULT);
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to requested name
        }
        return fallback;
    }

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String rawFilename = call.getString("filename");
        String base64Data = call.getString("base64Data");
        String mimeType = call.getString("mimeType", "application/octet-stream");

        if (rawFilename == null || rawFilename.trim().isEmpty() || base64Data == null || base64Data.isEmpty()) {
            call.reject("Faltan datos del archivo para guardar.");
            return;
        }

        String safeName = sanitizeFilename(rawFilename, "manual-pasofacil.pdf");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }

        try {
            byte[] bytes = decodeBase64(base64Data);
            Context ctx = getContext();
            String finalName = safeName;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = ctx.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + SUBFOLDER);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("No se pudo crear el archivo en Descargas.");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        resolver.delete(uri, null, null);
                        call.reject("No se pudo abrir el flujo de escritura en Descargas.");
                        return;
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeErr) {
                    resolver.delete(uri, null, null);
                    throw writeErr;
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, done, null, null);

                finalName = queryDisplayName(resolver, uri, safeName);
            } else {
                File downloadsRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                File appDir = new File(downloadsRoot, SUBFOLDER);
                if (!appDir.exists() && !appDir.mkdirs()) {
                    call.reject("No se pudo crear la carpeta Descargas/" + SUBFOLDER);
                    return;
                }
                File outFile = new File(appDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("filename", finalName);
            ret.put("displayPath", "Descargas/" + SUBFOLDER + "/" + finalName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error al guardar archivo: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String rawFilename = call.getString("filename");
        String base64Data = call.getString("base64Data");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String title = call.getString("title", "Compartir archivo");

        if (rawFilename == null || rawFilename.trim().isEmpty() || base64Data == null || base64Data.isEmpty()) {
            call.reject("Faltan datos del archivo para compartir.");
            return;
        }

        String safeName = sanitizeFilename(rawFilename, "manual-pasofacil.pdf");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }
        if (title == null || title.trim().isEmpty()) {
            title = "Compartir archivo";
        }

        try {
            byte[] bytes = decodeBase64(base64Data);
            Context ctx = getContext();
            File exportDir = new File(ctx.getCacheDir(), "exports");
            if (!exportDir.exists() && !exportDir.mkdirs()) {
                call.reject("No se pudo preparar el archivo temporal para compartir.");
                return;
            }
            File outFile = new File(exportDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(mimeType);
            sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("shared", true);
            ret.put("filename", safeName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error al compartir archivo: " + e.getMessage());
        }
    }
}

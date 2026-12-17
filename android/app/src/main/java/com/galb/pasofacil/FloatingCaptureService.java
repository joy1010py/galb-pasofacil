package com.galb.pasofacil;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

public class FloatingCaptureService extends Service {
    public static final String EXTRA_RESULT_CODE = "resultCode";
    public static final String EXTRA_RESULT_DATA = "resultData";

    private static final String CHANNEL_ID = "galb_pasofacil_capture";
    private static final int NOTIF_ID = 4102;
    private static final int SAMPLE_W = 80;
    private static final int SAMPLE_H = 45;
    private static final double SCENE_DIFF_THRESHOLD_PCT = 6.5;
    private static final int LUMA_PIXEL_THRESHOLD = 22;
    private static final long AUTO_CHECK_INTERVAL_MS = 750;
    private static final long AUTO_COOLDOWN_MS = 1800;

    private static final CopyOnWriteArrayList<String> capturedFiles = new CopyOnWriteArrayList<>();

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread imageThread;
    private Handler imageHandler;

    private WindowManager windowManager;
    private WindowManager.LayoutParams overlayParams;
    private View overlayView;
    private TextView countBadgeView;
    private TextView recordBtnView;
    private Handler mainHandler;

    private int screenW = 720;
    private int screenH = 1280;
    private int captureWidth = 720;
    private int captureHeight = 1280;

    private final Object frameLock = new Object();
    private Bitmap latestCleanBitmap;
    private Bitmap latestAnyBitmap;
    private int[] prevLuma;
    private long lastIdleSnapshotAt = 0;
    private long lastAutoCheckAt = 0;
    private long lastCaptureAt = 0;

    private volatile boolean isRecording = false;
    private volatile boolean captureInProgress = false;
    private volatile boolean acceptCleanFrames = false;
    private volatile boolean isStopping = false;

    public static List<String> drainCapturedFiles() {
        List<String> drained = new ArrayList<>();
        synchronized (capturedFiles) {
            drained.addAll(capturedFiles);
            capturedFiles.clear();
        }
        return drained;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        mainHandler = new Handler(Looper.getMainLooper());
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            );
        } else {
            startForeground(NOTIF_ID, notification);
        }

        int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
        Intent resultData;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent.class);
        } else {
            resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
        }

        if (resultCode != Activity.RESULT_OK || resultData == null) {
            stopAndCleanup(false);
            return START_NOT_STICKY;
        }

        isRecording = false;
        prevLuma = null;
        startProjection(resultCode, resultData);
        showOverlayBubble();
        return START_NOT_STICKY;
    }

    private void startProjection(int resultCode, Intent resultData) {
        tearDownProjection();

        MediaProjectionManager mpm =
            (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        mediaProjection = mpm.getMediaProjection(resultCode, resultData);
        if (mediaProjection == null) {
            stopAndCleanup(false);
            return;
        }

        // Android 14+ requires registering a MediaProjection.Callback before createVirtualDisplay
        mediaProjection.registerCallback(new MediaProjection.Callback() {
            @Override
            public void onStop() {
                if (!isStopping) {
                    mainHandler.post(() -> stopAndCleanup(true));
                }
            }
        }, mainHandler);

        int densityDpi = getResources().getDisplayMetrics().densityDpi;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && windowManager != null) {
            android.graphics.Rect bounds = windowManager.getCurrentWindowMetrics().getBounds();
            screenW = Math.max(1, bounds.width());
            screenH = Math.max(1, bounds.height());
        } else if (windowManager != null) {
            DisplayMetrics metrics = new DisplayMetrics();
            windowManager.getDefaultDisplay().getRealMetrics(metrics);
            screenW = Math.max(1, metrics.widthPixels);
            screenH = Math.max(1, metrics.heightPixels);
            densityDpi = metrics.densityDpi;
        }

        float scale = screenW > 1080 ? (1080f / screenW) : 1f;
        captureWidth = Math.max(2, Math.round(screenW * scale));
        captureHeight = Math.max(2, Math.round(screenH * scale));

        imageThread = new HandlerThread("StepCaptureReader");
        imageThread.start();
        imageHandler = new Handler(imageThread.getLooper());

        imageReader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2);
        imageReader.setOnImageAvailableListener(this::onFrameAvailable, imageHandler);

        virtualDisplay = mediaProjection.createVirtualDisplay(
            "GALB_PasoFacil_Capture",
            captureWidth,
            captureHeight,
            densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader.getSurface(),
            null,
            imageHandler
        );
    }

    private void onFrameAvailable(ImageReader reader) {
        if (isStopping) return;
        Image image = null;
        try {
            image = reader.acquireLatestImage();
            if (image == null) return;

            long now = System.currentTimeMillis();
            if (acceptCleanFrames) {
                Bitmap clean = imageToBitmap(image);
                if (clean != null) {
                    synchronized (frameLock) {
                        if (latestCleanBitmap != null && !latestCleanBitmap.isRecycled()) {
                            latestCleanBitmap.recycle();
                        }
                        latestCleanBitmap = clean;
                    }
                }
                return;
            }

            boolean shouldCheckAuto =
                isRecording
                    && !captureInProgress
                    && (now - lastAutoCheckAt >= AUTO_CHECK_INTERVAL_MS)
                    && (now - lastCaptureAt >= AUTO_COOLDOWN_MS);
            boolean shouldRefreshFallback = (now - lastIdleSnapshotAt >= 450);

            if (!shouldCheckAuto && !shouldRefreshFallback) {
                return;
            }

            Bitmap frame = imageToBitmap(image);
            if (frame == null) return;

            synchronized (frameLock) {
                if (latestAnyBitmap != null && !latestAnyBitmap.isRecycled()) {
                    latestAnyBitmap.recycle();
                }
                latestAnyBitmap = frame;
                lastIdleSnapshotAt = now;
            }

            if (shouldCheckAuto) {
                lastAutoCheckAt = now;
                Bitmap checkCopy = copyAnyBitmap();
                if (checkCopy != null) {
                    int[] currLuma = sampleLuma(checkCopy);
                    checkCopy.recycle();
                    double diff = computeDiffFromPrev(currLuma);
                    if (diff >= SCENE_DIFF_THRESHOLD_PCT) {
                        prevLuma = currLuma;
                        mainHandler.post(() -> triggerCleanCapture(true));
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (image != null) {
                image.close();
            }
        }
    }

    private Bitmap imageToBitmap(Image image) {
        Image.Plane[] planes = image.getPlanes();
        if (planes == null || planes.length == 0) return null;
        ByteBuffer buffer = planes[0].getBuffer();
        int pixelStride = planes[0].getPixelStride();
        int rowStride = planes[0].getRowStride();
        int rowPadding = rowStride - pixelStride * captureWidth;

        Bitmap padded = Bitmap.createBitmap(
            captureWidth + Math.max(0, rowPadding / pixelStride),
            captureHeight,
            Bitmap.Config.ARGB_8888
        );
        padded.copyPixelsFromBuffer(buffer);
        Bitmap cropped = Bitmap.createBitmap(padded, 0, 0, captureWidth, captureHeight);
        padded.recycle();
        return cropped;
    }

    private Bitmap copyAnyBitmap() {
        synchronized (frameLock) {
            if (latestAnyBitmap == null || latestAnyBitmap.isRecycled()) return null;
            return latestAnyBitmap.copy(Bitmap.Config.ARGB_8888, false);
        }
    }

    private Bitmap takeCapturedBitmapCopy() {
        synchronized (frameLock) {
            if (latestCleanBitmap != null && !latestCleanBitmap.isRecycled()) {
                Bitmap copy = latestCleanBitmap.copy(Bitmap.Config.ARGB_8888, false);
                latestCleanBitmap.recycle();
                latestCleanBitmap = null;
                return copy;
            }
            if (latestAnyBitmap != null && !latestAnyBitmap.isRecycled()) {
                return latestAnyBitmap.copy(Bitmap.Config.ARGB_8888, false);
            }
            return null;
        }
    }

    private int[] sampleLuma(Bitmap frame) {
        Bitmap tiny = Bitmap.createScaledBitmap(frame, SAMPLE_W, SAMPLE_H, false);
        int total = SAMPLE_W * SAMPLE_H;
        int[] pixels = new int[total];
        tiny.getPixels(pixels, 0, SAMPLE_W, 0, 0, SAMPLE_W, SAMPLE_H);
        tiny.recycle();

        int[] luma = new int[total];
        for (int i = 0; i < total; i++) {
            int c = pixels[i];
            int r = (c >> 16) & 0xff;
            int g = (c >> 8) & 0xff;
            int b = c & 0xff;
            luma[i] = (r * 77 + g * 150 + b * 29) >> 8;
        }
        return luma;
    }

    private double computeDiffFromPrev(int[] currLuma) {
        if (prevLuma == null) {
            return 100.0;
        }
        int changed = 0;
        for (int i = 0; i < currLuma.length; i++) {
            if (Math.abs(currLuma[i] - prevLuma[i]) > LUMA_PIXEL_THRESHOLD) {
                changed++;
            }
        }
        return (changed * 100.0) / currLuma.length;
    }

    private void saveBitmapAndNotify(Bitmap bitmap, boolean isAuto) {
        try {
            prevLuma = sampleLuma(bitmap);

            File dir = new File(getCacheDir(), "captures");
            if (!dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
            File outFile = new File(dir, "step_" + System.currentTimeMillis() + ".jpg");
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                bitmap.compress(Bitmap.CompressFormat.JPEG, 85, fos);
            }
            capturedFiles.add(outFile.getAbsolutePath());
            lastCaptureAt = System.currentTimeMillis();
            int total = capturedFiles.size();

            mainHandler.post(() -> {
                if (countBadgeView != null) {
                    countBadgeView.setText(String.valueOf(total));
                }
                String msg = isAuto
                    ? "Paso " + total + " (auto)"
                    : "Paso " + total + " capturado";
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
            });
        } catch (Exception ignored) {
        } finally {
            if (!bitmap.isRecycled()) {
                bitmap.recycle();
            }
        }
    }

    private void showOverlayBubble() {
        if (overlayView != null || windowManager == null) return;

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.HORIZONTAL);
        container.setGravity(Gravity.CENTER_VERTICAL);
        container.setPadding(dp(8), dp(6), dp(8), dp(6));

        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#E60F172A"));
        pillBg.setCornerRadius(dp(999));
        pillBg.setStroke(dp(1), Color.parseColor("#475569"));
        container.setBackground(pillBg);

        // Drag grip indicator
        TextView gripView = new TextView(this);
        gripView.setText("⋮⋮");
        gripView.setTextColor(Color.parseColor("#94A3B8"));
        gripView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        gripView.setPadding(dp(4), 0, dp(4), 0);
        container.addView(gripView);

        // Counter badge
        countBadgeView = new TextView(this);
        countBadgeView.setText(String.valueOf(capturedFiles.size()));
        countBadgeView.setTextColor(Color.WHITE);
        countBadgeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        countBadgeView.setGravity(Gravity.CENTER);
        countBadgeView.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#F43F5E"));
        badgeBg.setCornerRadius(dp(999));
        countBadgeView.setBackground(badgeBg);
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(dp(24), dp(24));
        badgeLp.rightMargin = dp(6);
        container.addView(countBadgeView, badgeLp);

        // Start / Pause auto-capture button (starts PAUSED so user chooses when to start)
        recordBtnView = new TextView(this);
        recordBtnView.setTextColor(Color.WHITE);
        recordBtnView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        recordBtnView.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        recordBtnView.setPadding(dp(10), dp(6), dp(10), dp(6));
        updateRecordButtonStyle();
        LinearLayout.LayoutParams recLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        recLp.rightMargin = dp(5);
        container.addView(recordBtnView, recLp);

        // Manual snap button
        TextView snapBtn = new TextView(this);
        snapBtn.setText("📷");
        snapBtn.setTextColor(Color.WHITE);
        snapBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        snapBtn.setPadding(dp(8), dp(5), dp(8), dp(5));
        GradientDrawable snapBg = new GradientDrawable();
        snapBg.setColor(Color.parseColor("#334155"));
        snapBg.setCornerRadius(dp(999));
        snapBtn.setBackground(snapBg);
        LinearLayout.LayoutParams snapLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        snapLp.rightMargin = dp(5);
        container.addView(snapBtn, snapLp);

        // Finish button
        TextView doneBtn = new TextView(this);
        doneBtn.setText("Listo");
        doneBtn.setTextColor(Color.WHITE);
        doneBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        doneBtn.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        doneBtn.setPadding(dp(10), dp(6), dp(10), dp(6));
        GradientDrawable doneBg = new GradientDrawable();
        doneBg.setColor(Color.parseColor("#E11D48"));
        doneBg.setCornerRadius(dp(999));
        doneBtn.setBackground(doneBg);
        container.addView(doneBtn);

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        overlayParams = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        );
        overlayParams.gravity = Gravity.TOP | Gravity.START;
        overlayParams.x = dp(16);
        overlayParams.y = dp(120);

        // Drag smoothly from anywhere on the pill while keeping taps responsive
        attachDragAndClick(container, null);
        attachDragAndClick(gripView, null);
        attachDragAndClick(countBadgeView, null);
        attachDragAndClick(recordBtnView, this::toggleRecording);
        attachDragAndClick(snapBtn, () -> triggerCleanCapture(false));
        attachDragAndClick(doneBtn, () -> stopAndCleanup(true));

        overlayView = container;
        windowManager.addView(overlayView, overlayParams);
    }

    private void updateRecordButtonStyle() {
        if (recordBtnView == null) return;
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(isRecording ? "#10B981" : "#4F46E5"));
        bg.setCornerRadius(dp(999));
        recordBtnView.setBackground(bg);
        recordBtnView.setText(isRecording ? "Pausar" : "Iniciar");
    }

    private void toggleRecording() {
        isRecording = !isRecording;
        updateRecordButtonStyle();
        if (isRecording) {
            prevLuma = null;
            lastAutoCheckAt = 0;
            triggerCleanCapture(false);
        } else {
            Toast.makeText(this, "Captura en pausa", Toast.LENGTH_SHORT).show();
        }
    }

    private void attachDragAndClick(View target, @Nullable Runnable onClick) {
        final int touchSlop = Math.max(dp(8), ViewConfiguration.get(this).getScaledTouchSlop());
        target.setOnTouchListener(new View.OnTouchListener() {
            private int initialX;
            private int initialY;
            private float initialTouchX;
            private float initialTouchY;
            private boolean dragging;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (overlayParams == null || overlayView == null || windowManager == null) {
                    return false;
                }
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        initialX = overlayParams.x;
                        initialY = overlayParams.y;
                        initialTouchX = event.getRawX();
                        initialTouchY = event.getRawY();
                        dragging = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - initialTouchX;
                        float dy = event.getRawY() - initialTouchY;
                        if (!dragging && Math.hypot(dx, dy) > touchSlop) {
                            dragging = true;
                        }
                        if (dragging) {
                            int maxX = Math.max(0, screenW - overlayView.getWidth());
                            int maxY = Math.max(0, screenH - overlayView.getHeight());
                            overlayParams.x = Math.max(0, Math.min(maxX, initialX + Math.round(dx)));
                            overlayParams.y = Math.max(0, Math.min(maxY, initialY + Math.round(dy)));
                            windowManager.updateViewLayout(overlayView, overlayParams);
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragging && onClick != null) {
                            onClick.run();
                        }
                        return true;
                }
                return false;
            }
        });
    }

    private void triggerCleanCapture(boolean isAuto) {
        if (overlayView == null || captureInProgress || isStopping) return;
        captureInProgress = true;

        synchronized (frameLock) {
            if (latestCleanBitmap != null && !latestCleanBitmap.isRecycled()) {
                latestCleanBitmap.recycle();
            }
            latestCleanBitmap = null;
        }

        // Hide the floating pill before capturing so it never appears in screenshots
        acceptCleanFrames = true;
        overlayView.setVisibility(View.INVISIBLE);

        mainHandler.postDelayed(() -> {
            if (isStopping) return;
            acceptCleanFrames = false;
            Bitmap shot = takeCapturedBitmapCopy();
            lastCaptureAt = System.currentTimeMillis();
            if (overlayView != null) {
                overlayView.setVisibility(View.VISIBLE);
            }
            captureInProgress = false;

            Handler handler = imageHandler;
            if (shot != null && handler != null) {
                handler.post(() -> saveBitmapAndNotify(shot, isAuto));
            } else if (shot != null) {
                shot.recycle();
            } else if (!isAuto) {
                Toast.makeText(this, "No se pudo capturar la pantalla", Toast.LENGTH_SHORT).show();
            }
        }, 220);
    }

    private void stopAndCleanup(boolean reopenApp) {
        if (isStopping) return;
        isStopping = true;
        isRecording = false;
        acceptCleanFrames = false;
        captureInProgress = false;
        removeOverlay();
        tearDownProjection();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();

        if (reopenApp) {
            Intent launch = new Intent(this, MainActivity.class);
            launch.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            );
            startActivity(launch);
        }
    }

    private void removeOverlay() {
        if (windowManager != null && overlayView != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
            overlayView = null;
        }
    }

    private void tearDownProjection() {
        if (virtualDisplay != null) {
            virtualDisplay.release();
            virtualDisplay = null;
        }
        if (imageReader != null) {
            imageReader.setOnImageAvailableListener(null, null);
            imageReader.close();
            imageReader = null;
        }
        if (imageThread != null) {
            imageThread.quitSafely();
            imageThread = null;
            imageHandler = null;
        }
        synchronized (frameLock) {
            if (latestCleanBitmap != null && !latestCleanBitmap.isRecycled()) {
                latestCleanBitmap.recycle();
            }
            latestCleanBitmap = null;
            if (latestAnyBitmap != null && !latestAnyBitmap.isRecycled()) {
                latestAnyBitmap.recycle();
            }
            latestAnyBitmap = null;
        }
        if (mediaProjection != null) {
            mediaProjection.stop();
            mediaProjection = null;
        }
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Captura de pantalla paso a paso",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("GALB - PasoFácil")
            .setContentText("Burbuja de captura lista")
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }

    @Override
    public void onDestroy() {
        isStopping = true;
        removeOverlay();
        tearDownProjection();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

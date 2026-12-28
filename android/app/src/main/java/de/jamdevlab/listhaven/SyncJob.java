package de.jamdevlab.listhaven;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONException;

import java.util.HashMap;
import java.util.Map;

/**
 * Opens a page of the app without a window. It syncs while the app is closed, so a reminder set on another device rings
 * here too (Android decides when: at best every 15 minutes, less often in battery saving), and it works for the widgets.
 */
public class SyncJob extends JobService {

    private static final int REGULAR = 1;
    private static final int SOON = 2;
    private static final int WIDGETS = 3;
    private static final long EVERY_MS = 15 * 60 * 1000; // the shortest Android allows
    private static final long LIMIT_MS = 60 * 1000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<Integer, Host> runs = new HashMap<>();

    /** Keeps the regular sync going. Without an account the job ends itself until the app was used again. */
    static void keepRunning(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(REGULAR) == null) jobs.schedule(job(context, REGULAR).setPeriodic(EVERY_MS).setPersisted(true).build());
    }

    /** One sync as soon as there is a network. */
    static void soon(Context context) {
        context.getSystemService(JobScheduler.class).schedule(job(context, SOON).setPersisted(true).build());
    }

    /** At once: takes over what was ticked in a widget and gets the widgets new data. */
    static void widgets(Context context) {
        JobInfo.Builder job = new JobInfo.Builder(WIDGETS, new ComponentName(context, SyncJob.class));
        if (Build.VERSION.SDK_INT >= 31) job.setExpedited(true);
        else job.setOverrideDeadline(0);
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        // Android limits how many expedited jobs an app may have; then a normal one has to do.
        if (jobs.schedule(job.build()) == JobScheduler.RESULT_FAILURE && Build.VERSION.SDK_INT >= 31) jobs.schedule(job.setExpedited(false).setOverrideDeadline(0).build());
    }

    private static JobInfo.Builder job(Context context, int id) {
        return new JobInfo.Builder(id, new ComponentName(context, SyncJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
    }

    @Override
    public boolean onStartJob(JobParameters job) {
        boolean widgets = job.getJobId() == WIDGETS;
        if (MainActivity.visible && !widgets) return false; // the open app syncs itself
        Host run = new Host(job);
        try {
            run.page = HostedPage.open(getApplicationContext(), widgets ? "widget" : "sync", run, () -> finish(run));
        } catch (RuntimeException e) { // no WebView, for example while Android updates it
            Log.w("ListHaven", "background sync", e);
            return false;
        }
        runs.put(job.getJobId(), run);
        main.postDelayed(() -> finish(run), LIMIT_MS);
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters job) {
        Host run = runs.remove(job.getJobId());
        if (run != null) run.page.destroy();
        return job.getJobId() != REGULAR; // the regular one comes back by itself
    }

    /** Does nothing when this run is already over. Stopping in the middle is safe: a sync round can be repeated. */
    private void finish(Host run) {
        if (!runs.remove(run.job.getJobId(), run)) return;
        run.page.destroy();
        jobFinished(run.job, false);
    }

    private class Host extends WidgetHost {
        private final JobParameters job;
        private WebView page;

        Host(JobParameters job) {
            super(getApplicationContext());
            this.job = job;
        }

        @JavascriptInterface
        public void schedule(String notifications) {
            try {
                Reminders.replaceAll(getApplicationContext(), notifications);
            } catch (JSONException e) {
                Log.w("ListHaven", "reminders", e);
            }
        }

        @JavascriptInterface
        public void news(String messages) {
            try {
                News.show(getApplicationContext(), messages);
            } catch (JSONException e) {
                Log.w("ListHaven", "news", e);
            }
        }

        @JavascriptInterface
        public void syncSoon() {
            soon(getApplicationContext());
        }

        @JavascriptInterface
        public void stop() {
            getSystemService(JobScheduler.class).cancel(REGULAR);
        }

        @JavascriptInterface
        public void done() {
            main.post(() -> finish(this)); // calls from the page arrive on another thread
        }
    }
}

package de.jamdevlab.listhaven;

import android.content.Context;
import android.content.Intent;
import android.text.SpannableString;
import android.text.format.DateFormat;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Hands the rows of a widget to the home screen, one view per task. */
public class WidgetRows extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent.getStringExtra(Widgets.EXTRA_SOURCE));
    }

    /** The tasks a widget shows. Today is decided here and not by the app, so it is right after midnight too. */
    static List<JSONObject> of(JSONObject data, String source, String today) {
        boolean due = Widgets.TODAY.equals(source);
        JSONObject list = Widgets.list(data, source);
        JSONArray all = due ? (data == null ? null : data.optJSONArray("due")) : list == null ? null : list.optJSONArray("rows");
        List<JSONObject> rows = new ArrayList<>();
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject row = all.optJSONObject(i);
            if (row != null && (!due || row.optString("due").compareTo(today) <= 0)) rows.add(row);
        }
        return rows;
    }

    /** Open tasks, counting what was just ticked. */
    static int open(Context context, JSONObject data, String source) {
        JSONObject list = Widgets.list(data, source);
        List<JSONObject> rows = of(data, source, Widgets.today());
        int open = list == null ? rows.size() : list.optInt("open"); // a long list has more tasks than rows
        for (JSONObject row : rows) {
            if (Widgets.isToggled(context, row.optString("id"))) open += row.optBoolean("done") ? 1 : -1;
        }
        return open;
    }

    /** "Today 14:00", "Tomorrow", "3 Jan"; the Today widget shows no word for its own day. */
    static String dueText(Context texts, JSONObject row, String today, boolean todayWidget) {
        String due = row.optString("due");
        if (due.isEmpty()) return "";
        String day;
        if (due.equals(today)) day = todayWidget ? "" : texts.getString(R.string.widget_today);
        else {
            Locale locale = texts.getResources().getConfiguration().getLocales().get(0);
            try {
                day = new SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, "dMMM"), locale).format(new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).parse(due));
            } catch (ParseException e) {
                day = due;
            }
        }
        return (day + " " + row.optString("time")).trim();
    }

    static final class Factory implements RemoteViewsFactory {
        private final Context context;
        private final String source;
        private List<JSONObject> rows = new ArrayList<>();
        private Context texts;
        private String today = "";

        Factory(Context context, String source) {
            this.context = context;
            this.source = source;
            this.texts = context;
        }

        @Override
        public void onDataSetChanged() {
            JSONObject data = Widgets.data(context);
            today = Widgets.today();
            rows = of(data, source, today);
            texts = Widgets.localized(context, data);
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_row);
            if (position >= rows.size()) return view; // the list became shorter while it was drawn
            JSONObject row = rows.get(position);
            String id = row.optString("id");
            String title = row.optString("title");
            boolean done = row.optBoolean("done") != Widgets.isToggled(context, id);
            boolean fixed = row.optBoolean("fixed");
            SpannableString shown = new SpannableString(title);
            if (done) shown.setSpan(new StrikethroughSpan(), 0, title.length(), 0);
            view.setTextViewText(R.id.widget_row_title, shown);
            view.setImageViewResource(R.id.widget_row_check, done ? R.drawable.widget_checked : R.drawable.widget_unchecked);
            view.setContentDescription(R.id.widget_row_check, texts.getString(done ? R.string.widget_reopen : R.string.widget_tick, title));
            view.setViewVisibility(R.id.widget_row_check, fixed ? View.INVISIBLE : View.VISIBLE);

            // Two views for the date: a colour set from here would not follow a change to dark mode.
            boolean late = !done && !row.optString("due").isEmpty() && row.optString("due").compareTo(today) < 0;
            String due = dueText(texts, row, today, Widgets.TODAY.equals(source));
            text(view, R.id.widget_row_late, late ? due : "");
            text(view, R.id.widget_row_due, late ? "" : due);
            text(view, R.id.widget_row_info, row.optString("info"));

            Intent task = new Intent().putExtra(WidgetClickActivity.EXTRA_ID, id).putExtra(Widgets.EXTRA_SOURCE, source);
            view.setOnClickFillInIntent(R.id.widget_row, task);
            if (!fixed) {
                view.setOnClickFillInIntent(R.id.widget_row_check, new Intent(task)
                    .putExtra(WidgetClickActivity.EXTRA_TICK, true)
                    .putExtra(WidgetClickActivity.EXTRA_DONE, !row.optBoolean("done"))
                    .putExtra(WidgetClickActivity.EXTRA_DUE, row.optString("due")));
            }
            return view;
        }

        private static void text(RemoteViews view, int id, String text) {
            view.setTextViewText(id, text);
            view.setViewVisibility(id, text.isEmpty() ? View.GONE : View.VISIBLE);
        }

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public long getItemId(int position) {
            return position < rows.size() ? rows.get(position).optString("id").hashCode() : position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null; // Android's own
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDestroy() {}
    }
}

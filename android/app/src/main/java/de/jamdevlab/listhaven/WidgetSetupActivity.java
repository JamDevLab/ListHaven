package de.jamdevlab.listhaven;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.ListView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Asks which list a list widget shows: when it is added, and later through "Edit" on the widget. */
public class WidgetSetupActivity extends AppCompatActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED); // leaving without a choice adds no widget
        int widget = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widget == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        JSONObject data = Widgets.data(this);
        JSONArray lists = data == null ? new JSONArray() : data.optJSONArray("lists");
        List<String> names = new ArrayList<>();
        for (int i = 0; i < lists.length(); i++) names.add(lists.optJSONObject(i).optString("name"));

        Context texts = Widgets.localized(this, data);
        setTitle(texts.getString(R.string.widget_choose));
        setContentView(R.layout.widget_setup);
        TextView empty = findViewById(R.id.widget_setup_empty);
        empty.setText(texts.getString(R.string.widget_open_app));
        ListView view = findViewById(R.id.widget_setup_lists);
        view.setEmptyView(empty);
        view.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, names));
        view.setOnItemClickListener((parent, row, position, id) -> {
            Widgets.choose(this, widget, lists.optJSONObject(position).optString("id"));
            Widgets.draw(this, AppWidgetManager.getInstance(this), widget, ListWidget.class);
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget));
            finish();
        });
    }
}

package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.RemoteViews;
import android.widget.TextView;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35, qualifiers = "en-xxhdpi")
public class WidgetsTest {

    private Context context;
    private final String today = Widgets.today();

    @Before
    public void data() {
        context = RuntimeEnvironment.getApplication();
        context.setTheme(R.style.AppTheme);
        Widgets.save(context, ("{'day':'" + today + "','language':'en','lists':["
            + "{'id':'shop','name':'Shopping','open':2,'rows':[{'id':'m','title':'Milk','info':'2 l'},{'id':'a','title':'Apples','fixed':true},{'id':'b','title':'Bread','done':true}]}],"
            + "'due':[{'id':'r','title':'Pay the rent','due':'2020-01-02','info':'Household'},{'id':'w','title':'Water the plants','due':'" + today + "','time':'18:00','info':'Household'},"
            + "{'id':'t','title':'Later','due':'" + day(1) + "'}]}").replace('\'', '"'));
    }

    private static String day(int later) {
        Calendar day = Calendar.getInstance();
        day.add(Calendar.DAY_OF_MONTH, later);
        return String.format(Locale.ROOT, "%tF", day);
    }

    @Test
    public void todayIsDecidedWhenTheWidgetIsDrawn() {
        assertEquals(2, WidgetRows.of(Widgets.data(context), Widgets.TODAY, today).size());
        assertEquals(3, WidgetRows.of(Widgets.data(context), Widgets.TODAY, day(1)).size());
        assertEquals(0, WidgetRows.of(null, Widgets.TODAY, today).size());
        assertEquals(0, WidgetRows.of(Widgets.data(context), "gone", today).size());
    }

    @Test
    public void aTickWaitsUntilTheAppTookItOver() throws Exception {
        Widgets.toggle(context, "w", true, today);
        assertEquals(1, WidgetRows.open(context, Widgets.data(context), Widgets.TODAY));
        assertEquals(today, new JSONObject(Widgets.toggles(context)).getJSONObject("w").getString("due"));
        assertTrue(new JSONObject(Widgets.toggles(context)).getJSONObject("w").getBoolean("done"));
        Widgets.toggled(context, "[\"w\"]");
        assertEquals("{}", Widgets.toggles(context));

        Widgets.toggle(context, "b", false, "");
        assertEquals(3, WidgetRows.open(context, Widgets.data(context), "shop"));
        Widgets.toggle(context, "b", false, "");
        assertEquals("a second tap takes it back", "{}", Widgets.toggles(context));
    }

    @Test
    public void rowsShowTheTask() throws Exception {
        View late = rows(Widgets.TODAY).get(0);
        assertEquals("Jan 2", text(late, R.id.widget_row_late));
        assertEquals(View.GONE, late.findViewById(R.id.widget_row_due).getVisibility());
        assertEquals("18:00", text(rows(Widgets.TODAY).get(1), R.id.widget_row_due));
        assertEquals("2 l", text(rows("shop").get(0), R.id.widget_row_info));
        assertEquals("a list to read only", View.INVISIBLE, rows("shop").get(1).findViewById(R.id.widget_row_check).getVisibility());
        assertEquals("Mark \"Bread\" as open", rows("shop").get(2).findViewById(R.id.widget_row_check).getContentDescription());
    }

    @Test
    public void everyStateDraws() throws Exception {
        assertEquals("Shopping", text(widget("shop", false), R.id.widget_title));
        assertEquals("2", text(widget("shop", true), R.id.widget_count));
        assertEquals("This list is gone. Tap to choose another one", text(widget("gone", false), R.id.widget_empty));
        RemoteViews fresh = Widgets.rows(context, context, null, 1, "", false);
        assertEquals("Open ListHaven once, then your lists appear here", text(fresh.apply(context, new FrameLayout(context)), R.id.widget_empty));
    }

    /** Draws pictures to look at (app/build/widgets); a layout Android cannot use in a widget fails here. */
    @Test
    public void pictures() throws Exception {
        draw("today", filled(Widgets.TODAY), 260, 220);
        draw("list", filled("shop"), 260, 220);
        draw("small", widget("shop", true), 180, 60);
    }

    @Test
    @Config(sdk = 35, qualifiers = "de-night-xxhdpi")
    public void picturesDarkGerman() throws Exception {
        Widgets.save(context, Widgets.data(context).put("language", "de").toString());
        draw("today-dark", filled(Widgets.TODAY), 260, 220);
        previews("-dark");
    }

    @Test
    public void picturesOfThePreviews() throws Exception {
        previews("");
    }

    private void previews(String suffix) throws Exception {
        for (int[] preview : new int[][] {{R.layout.widget_preview_today, 200, 190}, {R.layout.widget_preview_list, 200, 190}, {R.layout.widget_add, 150, 60}}) {
            View view = new RemoteViews(context.getPackageName(), preview[0]).apply(context, new FrameLayout(context));
            draw(context.getResources().getResourceEntryName(preview[0]) + suffix, view, preview[1], preview[2]);
        }
    }

    private View widget(String source, boolean small) {
        JSONObject data = Widgets.data(context);
        return Widgets.rows(context, Widgets.localized(context, data), data, 1, source, small).apply(context, new FrameLayout(context));
    }

    private List<View> rows(String source) {
        WidgetRows.Factory factory = new WidgetRows.Factory(context, source);
        factory.onDataSetChanged();
        List<View> rows = new ArrayList<>();
        for (int i = 0; i < factory.getCount(); i++) rows.add(factory.getViewAt(i).apply(context, new FrameLayout(context)));
        return rows;
    }

    /** The home screen fills the list through a service; here the rows are put in by hand. */
    private View filled(String source) {
        ViewGroup widget = (ViewGroup) widget(source, false);
        widget.removeView(widget.findViewById(R.id.widget_rows));
        widget.removeView(widget.findViewById(R.id.widget_empty));
        for (View row : rows(source)) widget.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return widget;
    }

    private static String text(View view, int id) {
        TextView text = view.findViewById(id);
        assertNotNull(text);
        return text.getText().toString();
    }

    private void draw(String name, View view, int width, int height) throws Exception {
        float scale = context.getResources().getDisplayMetrics().density;
        int w = (int) (width * scale);
        int h = (int) (height * scale);
        view.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        view.layout(0, 0, w, h);
        Bitmap picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        view.draw(new Canvas(picture));
        File folder = new File("build/widgets");
        assertTrue(folder.isDirectory() || folder.mkdirs());
        try (FileOutputStream out = new FileOutputStream(new File(folder, name + ".png"))) {
            assertTrue(picture.compress(Bitmap.CompressFormat.PNG, 100, out));
        }
    }
}

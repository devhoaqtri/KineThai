import android.app.UiAutomation;
import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;

/**
 * Prints the screen's accessibility tree as uiautomator-style XML, without waiting for the
 * UI to go idle.
 *
 * `uiautomator dump` first waits up to 10 s for a second with no accessibility events and
 * gives up with "could not get idle state" when there is none. TikTok's playing videos
 * never leave one, so every dump of its feed, a video or the sound sheet's preview failed,
 * and the posting scripts had to tap videos to pause them (taps that sometimes landed on
 * a button instead). This reads the same tree straight away.
 *
 * Runs as the shell user through app_process, with the system's uiautomator.jar on the
 * classpath for its hidden UiAutomationShellWrapper (reached by reflection, since that
 * jar is dex only and cannot be compiled against). Built by scripts/lib/ui-dump.ts.
 *
 *   CLASSPATH=/system/framework/uiautomator.jar:/data/local/tmp/kdump.dex \
 *     app_process /system/bin KDump
 */
public class KDump {
  public static void main(String[] args) throws Exception {
    Class<?> wrapperClass = Class.forName("com.android.uiautomator.core.UiAutomationShellWrapper");
    Object wrapper = wrapperClass.getDeclaredConstructor().newInstance();
    wrapperClass.getMethod("connect").invoke(wrapper);
    // What `uiautomator dump` does by default: views not marked important are kept.
    // Its name (and its misspelling) differs between Android versions; without it the default holds.
    for (String name : new String[] {"setCompressedLayoutHierarchy", "setCompressedLayoutHeirarchy"}) {
      try {
        wrapperClass.getMethod(name, boolean.class).invoke(wrapper, false);
        break;
      } catch (NoSuchMethodException missing) {
        // try the other spelling
      }
    }
    try {
      UiAutomation automation = (UiAutomation) wrapperClass.getMethod("getUiAutomation").invoke(wrapper);
      StringBuilder out = new StringBuilder("<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\">");
      boolean any = false;
      // The connection can answer before the tree is ready: a short retry, never an idle wait.
      // The active window only, as `uiautomator dump` reads it: the posting scripts' matchers
      // were written against that screen.
      for (int attempt = 0; attempt < 20 && !any; attempt += 1) {
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        if (root != null) {
          appendNode(out, root, 0);
          any = true;
        } else {
          Thread.sleep(100);
        }
      }
      out.append("</hierarchy>");
      if (!any) {
        System.err.println("KDump: no window to read");
        System.exit(2);
      }
      System.out.println(out);
    } finally {
      wrapperClass.getMethod("disconnect").invoke(wrapper);
    }
  }

  private static void appendNode(StringBuilder out, AccessibilityNodeInfo node, int index) {
    Rect bounds = new Rect();
    node.getBoundsInScreen(bounds);
    out.append("<node index=\"").append(index).append('"');
    attr(out, "text", node.getText());
    attr(out, "resource-id", node.getViewIdResourceName());
    attr(out, "class", node.getClassName());
    attr(out, "package", node.getPackageName());
    attr(out, "content-desc", node.getContentDescription());
    out.append(" clickable=\"").append(node.isClickable()).append('"');
    out.append(" enabled=\"").append(node.isEnabled()).append('"');
    out.append(" focused=\"").append(node.isFocused()).append('"');
    out.append(" scrollable=\"").append(node.isScrollable()).append('"');
    out.append(" selected=\"").append(node.isSelected()).append('"');
    out.append(" bounds=\"[").append(bounds.left).append(',').append(bounds.top).append("][")
        .append(bounds.right).append(',').append(bounds.bottom).append("]\">");
    for (int i = 0; i < node.getChildCount(); i += 1) {
      AccessibilityNodeInfo child = node.getChild(i);
      // Off-screen children (the feed's next video, a hidden tab) are left out, as uiautomator does.
      if (child != null && child.isVisibleToUser()) appendNode(out, child, i);
    }
    out.append("</node>");
  }

  private static void attr(StringBuilder out, String name, CharSequence value) {
    out.append(' ').append(name).append("=\"");
    if (value != null) {
      String s = value.toString();
      for (int i = 0; i < s.length(); i += 1) {
        char c = s.charAt(i);
        switch (c) {
          case '&': out.append("&amp;"); break;
          case '<': out.append("&lt;"); break;
          case '>': out.append("&gt;"); break;
          case '"': out.append("&quot;"); break;
          case '\n': out.append("&#10;"); break;
          default: out.append(c);
        }
      }
    }
    out.append('"');
  }
}

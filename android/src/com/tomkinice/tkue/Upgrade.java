package com.tomkinice.tkue;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Only resume an existing, user-enabled connection after an in-place update. */
public final class Upgrade extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        if (!ReviewLink.enabled(context) || !ReviewLink.allowed(context)) return;
        try { ReviewLink.start(context); }
        catch (IllegalStateException | SecurityException ignored) {
            // Keep the preference and retry on the next foreground visit.
        }
    }
}

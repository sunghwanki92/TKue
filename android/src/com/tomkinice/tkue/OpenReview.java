package com.tomkinice.tkue;
import android.app.*;
import android.os.*;
import android.content.*;
import java.util.concurrent.atomic.AtomicReference;
import static com.tomkinice.tkue.Host.*;

// A notification may navigate to one request. No intent performs a decision.
public final class OpenReview extends Activity {
    private static final AtomicReference<String[]> target=new AtomicReference<>();
    static String[] take(){return target.getAndSet(null);}
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        Intent i=getIntent();
        String pc=i.getStringExtra("pc"),id=i.getStringExtra("id"),phase=i.getStringExtra("phase");
        if(isPC(pc)&&isId(id)&&phase!=null&&PHASES.contains(phase)){
            String ref=id+"."+phase;
            target.set(new String[]{pc,id,phase});
            Context app=getApplicationContext();
            prefs(this).edit().putString("opened."+pc,ref).putString("pendingOpen."+pc,ref).apply();
            new Thread(()->{try{ReviewLink.pendingAcks(app);}catch(Exception ignored){}},"tkue-open-receipt").start();
            startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        }
        finish();
    }
}

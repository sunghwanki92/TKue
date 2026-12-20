package com.tomkinice.tkue;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import static com.tomkinice.tkue.Host.safe;

// A scan can prefill one address. No code, token, command or caller-supplied Intent is accepted.
public final class PairAddress extends Activity {
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        Intent source=getIntent();
        String raw=source.getDataString();
        String marker="tkue-pair://connect/";
        if(saved==null&&Intent.ACTION_VIEW.equals(source.getAction())&&raw!=null&&raw.startsWith(marker)&&raw.length()<180){
            String origin="https://"+raw.substring(marker.length());
            if(safe(origin)){
                Intent form=new Intent(this,Devices.class);
                form.putExtra("prefill",origin);
                startActivity(form);
            }
        }
        finish();
    }
}

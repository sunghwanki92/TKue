package com.tomkinice.tkue;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.*;
import android.text.method.PasswordTransformationMethod;
import android.view.*;
import android.widget.*;
import android.view.inputmethod.EditorInfo;
import static com.tomkinice.tkue.Host.*;

/** Only a person with the number in the active PC terminal can enroll. */
public final class Devices extends Activity {
    private LinearLayout rows;
    private ScrollView scroll;
    private TextView hint;
    private Button pair,back;
    private EditText address,digits;
    private boolean sending;
    private static final int GREEN=0xff086d56,INK=0xff143d35,MUTED=0xff4e6b61,WHITE=0xffffffff;
    private int px(int n){return (int)(getResources().getDisplayMetrics().density*n+.5f);}
    private GradientDrawable bg(int color,int border){
        GradientDrawable g=new GradientDrawable();
        g.setCornerRadius(px(14));g.setColor(color);
        if(border!=0)g.setStroke(px(1),border);
        return g;
    }
    private <T extends View>T row(T v,int gap){
        LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(-1,-2);
        layout.topMargin=px(gap);rows.addView(v,layout);return v;
    }
    private TextView label(String s,int size,int color,boolean bold,int gap){
        TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(color);
        if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setLineSpacing(px(3),1);return row(v,gap);
    }
    private EditText field(String name,boolean pin){
        EditText v=new EditText(this);v.setTextSize(17);v.setTextColor(INK);
        v.setSingleLine(true);v.setHint(name);v.setHintTextColor(MUTED);v.setContentDescription(name);
        v.setFilters(new InputFilter[]{new InputFilter.LengthFilter(pin?8:176)});
        v.setInputType(pin?InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD:
          InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        if(pin)v.setTransformationMethod(PasswordTransformationMethod.getInstance());
        v.setImeOptions((pin?EditorInfo.IME_ACTION_DONE:EditorInfo.IME_ACTION_NEXT)|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        v.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);v.setSaveEnabled(false);
        v.setBackground(bg(WHITE,0xffb9cfc5));v.setPadding(px(15),px(13),px(15),px(13));
        return row(v,8);
    }
    private Button button(String s,boolean primary,View.OnClickListener listener){
        Button b=new Button(this);b.setMinHeight(px(53));b.setTextSize(16);
        b.setAllCaps(false);b.setText(s);b.setTextColor(primary?WHITE:INK);
        b.setTypeface(Typeface.DEFAULT_BOLD);b.setBackground(bg(primary?GREEN:WHITE,primary?0:0xffcbdcd4));
        b.setFilterTouchesWhenObscured(true);b.setOnClickListener(v->{if(!sending)listener.onClick(v);});return row(b,14);
    }
    @Override public void onCreate(Bundle s){
        super.onCreate(s);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        setContent();
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,()->{
            if(!sending){if(any())home();else finish();}
        });
    }
    private void setContent(){
        scroll=new ScrollView(this);rows=new LinearLayout(this);
        scroll.setFillViewport(true);scroll.setBackgroundColor(0xfff3f7f4);
        rows.setOrientation(LinearLayout.VERTICAL);
        rows.setOnApplyWindowInsetsListener((v,w)->{
            Insets bars=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            int pad=Math.max(px(23),(getResources().getDisplayMetrics().widthPixels-px(560))/2);
            v.setPadding(pad+bars.left,px(30)+bars.top,pad+bars.right,px(40)+bars.bottom);
            return w;
        });
        rows.setPadding(px(23),px(30),px(23),px(40));scroll.addView(rows);
        setContentView(scroll);
        label("Tkue AI승인함",16,GREEN,true,5);
        label(any()?"내 PC 관리":"내 PC와 연결하세요",26,INK,true,15);
        if(any()){
            for(String key:PCS)if(paired(key))button(pc(key)+" 연결 해제",false,v->confirm(key));
            back=button("승인함 열기",true,v->home());
        }
        if(paired("mac")&&paired("office")){
            hint=label("Mac과 Windows를 한 대씩 연결했습니다. 사본을 바꾸려면 해당 PC의 연결을 해제하고 새 번호로 다시 연결하세요.",15,MUTED,false,19);
            return;
        }
        String received=getIntent().getStringExtra("prefill");
        boolean fromPC=safe(received);
        label(fromPC?"내 PC에서 연 QR이 맞는지 주소를 확인하고 PC의 여덟 자리 번호를 입력하세요.":"PC의 ‘휴대폰·태블릿 연결하기’를 누르세요. 같은 계정으로 Tailscale을 켜고 카메라로 QR을 열어 ‘Tkue 앱으로 연결’을 누르면 주소가 채워집니다.",15,MUTED,false,12);
        label("PC 주소",15,INK,true,23);address=field("내 PC 주소 · .ts.net:8479",false);
        label("연결 번호",15,INK,true,17);digits=field("여덟 자리 숫자",true);
        pair=button(any()?"다른 PC 연결하기":"연결하기",true,v->connect());
        digits.setOnEditorActionListener((v,action,e)->{if(action==EditorInfo.IME_ACTION_DONE){connect();return true;}return false;});
        hint=label("번호가 만료되면 PC에서 ‘새 번호 받기’를 누르세요. 다른 사람이 보낸 주소나 번호는 입력하지 마세요.",14,MUTED,false,18);
        hint.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        if(fromPC){
            address.setText(received);
            digits.requestFocus();
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }else{
            rows.setFocusableInTouchMode(true);rows.requestFocus();
        }
    }
    private void home(){
        if(sending)return;
        startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));finish();
    }
    private void working(String msg){
        sending=true;hint.setTextColor(MUTED);hint.setText(msg);
        if(pair!=null)pair.setEnabled(false);
        if(back!=null)back.setEnabled(false);
    }
    private void done(boolean resume){
        sending=false;
        if(resume){
            ReviewLink.stopLocal(this);
            if(any())prefs(this).edit().putBoolean("listen",true).commit();
        }
    }
    private void connect(){
        if(sending)return;
        String host=address.getText().toString(),pin=digits.getText().toString();
        boolean resume=ReviewLink.enabled(this);
        working("PC와 연결하고 있습니다.");digits.setText("");
        new Thread(()->{
            try{
                Host.pair(host,pin);
                runOnUiThread(()->{done(resume);if(!isDestroyed())home();});
            }catch(Exception e){
                runOnUiThread(()->{
                    if(isDestroyed())return;
                    sending=false;pair.setEnabled(true);if(back!=null)back.setEnabled(true);
                    hint.setTextColor(0xff953e14);hint.setText(explain(e));
                    scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));
                });
            }
        },"tkue-enroll").start();
    }
    private void confirm(String key){
        new AlertDialog.Builder(this).setTitle(pc(key)+" 연결을 끊을까요?")
         .setMessage("이 기기의 해당 PC 임시 입력과 연결 정보가 지워집니다. PC에 저장한 사본은 유지됩니다. PC가 꺼져 있다면 다시 켠 뒤 연결 관리에서 기기 등록도 정리하세요.")
         .setNegativeButton("취소",null).setPositiveButton("연결 해제",(d,w)->remove(key)).show();
    }
    private void remove(String key){
        if(sending)return;
        working("기기 등록을 정리하고 있습니다.");
        boolean resume=ReviewLink.enabled(this);
        new Thread(()->{
            boolean confirmed=false;
            try{new Host(key).call("/leave",obj());confirmed=true;}catch(Exception ignored){}
            forget(key);
            boolean ok=confirmed;
            runOnUiThread(()->{
                done(resume);
                if(!isDestroyed()){
                    setContent();
                    hint.setText(ok?"기기 연결을 해제했습니다.":"이 기기의 연결만 끊었습니다. PC 연결 관리에서 기기 등록도 해제하세요.");
                }
            });
        },"tkue-disconnect").start();
    }
}

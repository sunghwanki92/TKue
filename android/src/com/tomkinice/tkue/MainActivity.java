package com.tomkinice.tkue;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.*;
import android.util.TypedValue;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static com.tomkinice.tkue.Host.*;

public final class MainActivity extends Activity {
    static final int FOREST=0xff063e35,GREEN=0xff00705a,MINT=0xffdff5e9,PISTACHIO=0xffadf4d3,
        BG=0xfff3f6f4,INK=0xff152d28,SOFT=0xff50695f,LINE=0xffd2e2da,WHITE=Color.WHITE,
        ALERT=0xff933f18,PEACH=0xfffff0e1,GREY=0xffe2eae6;
    static final int MATCH=ViewGroup.LayoutParams.MATCH_PARENT,WRAP=ViewGroup.LayoutParams.WRAP_CONTENT;
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService pool=Executors.newFixedThreadPool(3);
    final Map<String,JSONObject> tasks=new LinkedHashMap<>();
    final Set<String> online=new HashSet<>(),faults=new HashSet<>();
    SharedPreferences store;
    LinearLayout root,head,nav,body,foot;
    ScrollView scroll;
    TextView status,tag,info;
    Button notify,submit,reload;
    Dialog editor;
    JSONObject warnings=new JSONObject();
    AlertDialog confirmation;
    TextView selectionSummary;
    String current="",signature="",message="",slot="",mode="",targetId="",targetPhase="",navWarning="";
    boolean loaded=false,connected=false,busy=false,resumed=false,previewing=false,reading=false,
        readAgain=false,handleConflict=false,permissionPending=false,closingLink=false;
    int version=0;
    JSONObject item,choice;
    String checkedChoice="",seal="";
    final BroadcastReceiver changes=new BroadcastReceiver(){
        public void onReceive(Context c,Intent i){
            if(!ReviewLink.CHANGED.equals(i.getAction()))return;
            header();
            if(resumed)refresh();
        }
    };
    interface Query {JSONObject get()throws Exception;}
    interface Success {void apply(JSONObject j);}
    interface Fail {void error(Exception e);}
    void query(Query q,Success success,Fail failure){
        if(isDestroyed()||isFinishing())return;
        pool.execute(()->{
            try{
                JSONObject o=q.get();
                main.post(()->{if(!isFinishing()&&!isDestroyed())success.apply(o);});
            }catch(Exception e){main.post(()->{if(!isFinishing()&&!isDestroyed())failure.error(e);});}
        });
    }
    int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    boolean wide(){return getResources().getConfiguration().screenWidthDp>=650;}
    int pad(){return wide()?22:16;}
    GradientDrawable shape(int fill,int border,float radius){
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(fill);bg.setCornerRadius(dp(radius));
        if(border!=0)bg.setStroke(dp(1),border);return bg;
    }
    LinearLayout box(boolean row){
        LinearLayout b=new LinearLayout(this);b.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        if(row)b.setGravity(Gravity.CENTER_VERTICAL);return b;
    }
    TextView text(String s,float size,int c,boolean bold){
        TextView v=new TextView(this);v.setText(s);v.setTextSize(TypedValue.COMPLEX_UNIT_SP,size);v.setTextColor(c);
        v.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));
        v.setLineSpacing(dp(2),1);v.setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY);
        return v;
    }
    void inset(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    <T extends View>T add(LinearLayout row,T v,int gap){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(row.getOrientation()==LinearLayout.HORIZONTAL?WRAP:MATCH,WRAP);
        if(row.getOrientation()==LinearLayout.HORIZONTAL)lp.setMarginStart(dp(gap));else lp.topMargin=dp(gap);
        row.addView(v,lp);return v;
    }
    <T extends View>T flex(LinearLayout row,T v,int gap){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,WRAP,1);
        lp.setMarginStart(dp(gap));row.addView(v,lp);return v;
    }
    Button button(String s,boolean strong,View.OnClickListener l){
        Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextSize(15);b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(dp(48));b.setStateListAnimator(null);
        b.setBackground(shape(strong?GREEN:WHITE,strong?0:LINE,13));b.setTextColor(strong?WHITE:FOREST);
        inset(b,13,10);b.setOnClickListener(l);b.setFilterTouchesWhenObscured(true);return b;
    }
    void enabled(Button b,boolean yes){b.setEnabled(yes);b.setAlpha(yes?1f:.51f);}
    TextView note(LinearLayout parent,String s,boolean warn,int gap){
        TextView v=text(s,14,warn?ALERT:FOREST,false);v.setBackground(shape(warn?PEACH:MINT,0,11));
        inset(v,13,12);return add(parent,v,gap);
    }
    LinearLayout card(LinearLayout parent,int gap){
        LinearLayout b=box(false);inset(b,15,13);b.setBackground(shape(WHITE,LINE,15));return add(parent,b,gap);
    }
    void fit(){
        int x=Math.max(dp(pad()),(getResources().getDisplayMetrics().widthPixels-dp(740))/2);
        head.setPadding(x,dp(9),x,dp(8));body.setPadding(x,dp(9),x,dp(16));
        nav.setPadding(x,dp(12),x,dp(3));foot.setPadding(x,dp(7),x,dp(10));
    }
    void build(){
        root=box(false);root.setBackgroundColor(BG);
        head=box(true);head.setBackgroundColor(FOREST);add(root,head,0);
        ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.small);
        icon.setImageTintList(ColorStateList.valueOf(PISTACHIO));head.addView(icon,dp(29),dp(29));
        LinearLayout brand=flex(head,box(false),9);
        TextView name=add(brand,text("Tkue AI승인함",19,WHITE,true),0);
        name.setMaxLines(1);name.setAutoSizeTextTypeUniformWithConfiguration(12,19,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        tag=add(brand,text("공개 베타",12,0xffb7e6d4,false),0);
        notify=add(head,button("알림 켜기",false,v->manage()),6);
        reload=add(head,button("PC 관리",false,v->devices()),7);
        for(Button b:new Button[]{reload,notify}){
            b.setTextSize(13);inset(b,10,7);b.setBackground(shape(0xff19584c,0,12));b.setTextColor(WHITE);
        }
        nav=add(root,box(true),0);
        scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        body=box(false);scroll.addView(body,new ScrollView.LayoutParams(MATCH,WRAP));
        root.addView(scroll,new LinearLayout.LayoutParams(MATCH,0,1));
        foot=add(root,box(false),0);foot.setBackgroundColor(WHITE);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            Insets safe=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(safe.left,safe.top,safe.right,safe.bottom);return insets;
        });
        getWindow().setDecorFitsSystemWindows(false);
        LinearLayout mainBox=box(false);mainBox.setBackgroundColor(FOREST);
        mainBox.addView(root,new LinearLayout.LayoutParams(MATCH,MATCH));
        setContentView(mainBox);
        getWindow().setBackgroundDrawable(shape(FOREST,0,0));
        root.setOnApplyWindowInsetsListener((v,w)->{
            Insets sys=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            int bottom=Math.max(sys.bottom,w.getInsets(WindowInsets.Type.ime()).bottom);
            mainBox.setPadding(sys.left,sys.top,sys.right,0);
            root.setPadding(0,0,0,bottom);
            return w;
        });
        fit();header();
        add(body,text("내 승인함을 연결하고 있어요",21,FOREST,true),20);
    }
    @Override public void onConfigurationChanged(Configuration cfg){
        super.onConfigurationChanged(cfg);fit();root.requestApplyInsets();
    }
    @Override protected void onCreate(Bundle s){
        super.onCreate(s);store=prefs(this);ReviewLink.channels(this);
        build();
        registerReceiver(changes,new IntentFilter(ReviewLink.CHANGED),Context.RECEIVER_NOT_EXPORTED);
        if(s!=null)current=s.getString("pc","");
    }
    @Override protected void onSaveInstanceState(Bundle s){s.putString("pc",current);super.onSaveInstanceState(s);}
    @Override protected void onResume(){
        super.onResume();resumed=true;
        if(!any()){devices();return;}
        String selected=store.getString("pc","");
        if(paired(selected)&&!selected.equals(current)){current=selected;signature="";}

        if(ReviewLink.enabled(this)&&ReviewLink.allowed(this)&&!ReviewLink.running)startLink();
        jump();header();refresh();
    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);jump();if(resumed)refresh();}
    void jump(){
        String[] to=OpenReview.take();if(to==null)return;
        if(busy){message="저장 확인이 끝난 뒤 "+pc(to[0])+" 탭을 선택하세요.";return;}
        if(editor!=null&&editor.isShowing()){editor.dismiss();editor=null;}
        current=to[0];targetId=to[1];targetPhase=to[2];navWarning="";signature="";version++;
        store.edit().putString("pc",current).apply();clearCheck();
    }
    @Override protected void onPause(){resumed=false;dismissConfirmation();super.onPause();}
    @Override protected void onDestroy(){
        unregisterReceiver(changes);main.removeCallbacksAndMessages(null);pool.shutdownNow();
        if(editor!=null)editor.dismiss();super.onDestroy();
    }
    void header(){
        tag.setText((slot.isEmpty()?"":slot(slot)+"  ·  ")+("check".equals(mode)?"사본 확인":"공개 베타"));
        boolean on=ReviewLink.enabled(this)&&ReviewLink.allowed(this);
        notify.setText(on?(ReviewLink.status.contains("복구")?"연결 대기":"알림 켜짐"):"알림 켜기");
        notify.setTextColor(on?PISTACHIO:FOREST);
        notify.setBackground(shape(on?0xff19584c:PISTACHIO,0,12));
        enabled(notify,!closingLink&&!permissionPending&&!busy);
        enabled(reload,!reading&&!busy);
    }
    void manage(){
        if(ReviewLink.enabled(this)&&ReviewLink.allowed(this)){
            new AlertDialog.Builder(this).setTitle("Tkue AI승인함 알림").setMessage(ReviewLink.status+
                "\n\nTailscale로 내 PC에 직접 연결합니다. 앱을 닫아도 준비 중인 연결 알림이 남고, 새 요청과 저장·복구 결과가 도착합니다.\n\n휴대폰을 다시 켜면 이 앱을 한 번 열어 주세요.")
                .setPositiveButton("계속 받기",null).setNegativeButton("알림 끄기",(d,w)->stopLink()).show();
            return;
        }
        if(checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
            permissionPending=true;header();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},22);
        }else if(!ReviewLink.allowed(this))openSettings();
        else startLink();
    }
    void openSettings(){
        new AlertDialog.Builder(this).setTitle("앱 알림을 확인해 주세요")
         .setMessage("Tkue AI승인함의 승인 요청과 결과 알림을 허용하면 이 기기에서 받을 수 있습니다.")
         .setNegativeButton("나중에",null).setPositiveButton("알림 설정",(d,w)->startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()))).show();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request!=22)return;
        permissionPending=false;header();
        if(ReviewLink.allowed(this))startLink();else openSettings();
    }
    void startLink(){
        try{ReviewLink.start(this);header();signature="";if(resumed)refresh();}
        catch(RuntimeException ex){ReviewLink.stopLocal(this);header();pop("연결 시작이 보류됐습니다. 앱에서 다시 시도하세요.");}
    }
    void stopLink(){
        closingLink=true;ReviewLink.stopLocal(this);header();
        query(()->post("/native",obj("action","stop")),j->{closingLink=false;signature="";refresh();},
        e->{closingLink=false;header();pop("이 기기의 연결을 중지했습니다. PC 연결은 다시 확인해 주세요.");});
    }
    void pop(String m){Toast.makeText(this,m,Toast.LENGTH_LONG).show();}

    void devices(){
        if(!busy&&!reading&&!previewing){
            startActivity(new Intent(this,Devices.class));finish();
        }
    }
    void refresh(){
        if(!resumed||busy)return;
        if(reading){readAgain=true;return;}
        reading=true;header();
        query(()->post("/native",obj("action","inbox")),j->{
            reading=false;
            if(busy)return;
            receive(j);
            if(readAgain){readAgain=false;refresh();}
        },e->{
            reading=false;connected=false;header();version++;clearCheck();
            if(!loaded){body.removeAllViews();note(body,explain(e),true,14);
                add(body,button("다시 연결",true,v->refresh()),14);}
            else{signature="";message=explain(e);if(editor==null)draw(false);}
        });
    }
    void receive(JSONObject feed){
        String who=feed.optString("slot");
        if(!"android".equals(who)){connected=false;return;}
        String sig=feed.toString();slot=who;mode=feed.optString("mode");
        connected=true;loaded=true;header();
        if(sig.equals(signature)&&!busy){updateAction();return;}
        if(editor!=null&&editor.isShowing()){
            if(item!=null&&!containsRevision(feed,item)){
                handleConflict=true;pop("PC의 제안이 바뀌었습니다. 현재 입력은 임시 보관합니다.");
            }
            return;
        }
        boolean reset=signature.isEmpty();
        signature=sig;tasks.clear();version++;clearCheck();
        online.clear();faults.clear();
        warnings=feed.optJSONObject("warnings");fillSet(online,feed.optJSONArray("online"));fillSet(faults,feed.optJSONArray("faults"));
        JSONArray list=feed.optJSONArray("tasks");
        for(int n=0;list!=null&&n<list.length();n++){
            JSONObject t=list.optJSONObject(n);
            if(t!=null&&isPC(t.optString("pc"))&&isId(t.optString("id"))&&t.optJSONArray("parts")!=null)
                tasks.put(t.optString("pc"),t);
        }
        if(!isPC(current)){
            String last=store.getString("pc","");
            current=paired(last)?last:paired("mac")?"mac":"office";
            if(!pending(tasks.get(current)))for(String key:PCS)if(pending(tasks.get(key))){current=key;break;}
        }
        showItem(reset);
    }
    void fillSet(Set<String> target,JSONArray list){
        for(int n=0;list!=null&&n<list.length();n++)target.add(list.optString(n));
    }
    boolean containsRevision(JSONObject feed,JSONObject task){
        JSONArray list=feed.optJSONArray("tasks");
        for(int i=0;list!=null&&i<list.length();i++){
            JSONObject t=list.optJSONObject(i);
            if(t!=null&&task.optString("id").equals(t.optString("id"))&&task.optString("rev").equals(t.optString("rev"))&&pending(t))return true;
        }return false;
    }
    boolean pending(JSONObject a){return a!=null&&"pending".equals(a.optString("status"));}
    static boolean restored(JSONObject a){return a!=null&&a.optJSONObject("undo")!=null&&"restored".equals(a.optJSONObject("undo").optString("status"));}
    boolean held(JSONObject a){return a!=null&&a.optJSONObject("undo")!=null&&"held".equals(a.optJSONObject("undo").optString("status"));}
    boolean pendingSave(JSONObject a){
        if(a==null)return false;
        String s=a.optString("status");
        return "saving".equals(s)||"unknown".equals(s)||(a.has("undo")&&!restored(a)&&!held(a));
    }
    boolean saved(JSONObject a){return a!=null&&"saved".equals(a.optString("status"))&&a.optBoolean("checked");}
    void dismissConfirmation(){
        AlertDialog open=confirmation;
        confirmation=null;
        if(open!=null)open.dismiss();
    }
    void clearCheck(){dismissConfirmation();checkedChoice="";seal="";previewing=false;}
    void showItem(boolean reset){
        version++;message="";clearCheck();item=tasks.get(current);
        if(!targetId.isEmpty()){
            boolean old=item==null||!targetId.equals(item.optString("id"));
            navWarning=old?"이 알림의 요청은 끝났거나 새 제안으로 바뀌었습니다. 최신 내용을 다시 확인하세요.":"";
            targetId="";targetPhase="";
        }
        if(item!=null){
            if(pending(item)){
                choice=obj("rev",item.optString("rev"),"selected",new JSONArray(),"edits",new JSONObject());
                String key="pick."+item.optString("pc");
                try{
                    JSONObject old=new JSONObject(store.getString(key,"{}"));
                    if(old.optString("rev").equals(item.optString("rev"))&&old.optJSONObject("edits")!=null&&old.optJSONArray("selected")!=null)
                        choice=old;
                }catch(JSONException ignored){}
            }else choice=item.optJSONObject("choice");
        }else choice=null;
        if(!pending(item)&&item!=null&&saved(item))store.edit().remove("pick."+current).apply();
        draw(reset);
        if(pending(item)&&selectedCount()>0&&navWarning.isEmpty())schedulePreview();
        if(pendingSave(item))main.postDelayed(this::refresh,2300);
    }
    void switchPC(String k){
        if(!paired(k)){devices();return;}
        if(busy)return;
        current=k;store.edit().putString("pc",k).apply();
        navWarning="";targetId="";showItem(true);refresh();
    }
    String description(String k){
        JSONObject a=tasks.get(k);
        if(!paired(k))return "새로 연결";
        if(!connected||!online.contains(k))return "연결 대기";
        if(faults.contains(k))return "보호 중";
        if(a==null)return "대기";
        if(pending(a))return "검토 대기";
        if(pendingSave(a))return "확인 중";
        if(restored(a))return "복구 완료";
        if(held(a))return "복구 보류";
        return saved(a)?"저장 완료":"반영 보류";
    }
    void navigation(){
        nav.removeAllViews();
        for(String k:PCS){
            boolean on=current.equals(k);
            LinearLayout b=box(false);inset(b,13,10);b.setMinimumHeight(dp(64));
            b.setBackground(shape(on?FOREST:WHITE,on?0:LINE,14));
            add(b,text(pc(k),16,on?WHITE:INK,true),0);
            add(b,text((online.contains(k)&&connected?"●  ":"○  ")+description(k),12,on?PISTACHIO:GREEN,false),1);
            b.setContentDescription(pc(k)+"  "+description(k));b.setFocusable(true);b.setClickable(true);
            b.setOnClickListener(v->switchPC(k));flex(nav,b,k.equals("mac")?0:10);
        }
    }
    String codeOf(JSONObject p){return p.optString("key");}
    boolean selected(String key){
        if(choice==null)return false;
        JSONArray list=choice.optJSONArray("selected");
        for(int i=0;list!=null&&i<list.length();i++)if(key.equals(list.optString(i)))return true;
        return false;
    }
    int selectedCount(){return choice==null?0:choice.optJSONArray("selected").length();}
    void accept(JSONObject p,boolean yes,Object edit){
        if(!pending(item)||busy||p.optBoolean("locked")||!current.equals(item.optString("pc")))return;
        // Ignore a click from a view detached by a PC switch or a new revision.
        boolean belongs=false;
        for(int i=0;i<parts().length();i++)if(parts().optJSONObject(i)==p){belongs=true;break;}
        if(!belongs)return;
        String key=codeOf(p);
        JSONArray list=new JSONArray();
        JSONObject edits=choice.optJSONObject("edits");
        if(!yes||edit==null)edits.remove(key);else put(edits,key,edit);
        for(int i=0;i<parts().length();i++){
            String k=codeOf(parts().optJSONObject(i));
            if(k.equals(key)?yes:selected(k))list.put(k);
        }
        put(choice,"selected",list);
        version++;clearCheck();message="";
        store.edit().putString("pick."+current,choice.toString()).apply();
        draw(false);schedulePreview();
    }
    JSONArray parts(){return item.optJSONArray("parts");}
    Object edit(JSONObject p){return choice==null?null:choice.optJSONObject("edits").opt(codeOf(p));}
    String shown(JSONObject p){
        Object e=edit(p);
        if(e instanceof String)return (String)e;
        if(e instanceof JSONObject)return ((JSONObject)e).optString("text");
        return p.optString("to","");
    }
    boolean changed(JSONObject p){return edit(p)!=null&&!shown(p).equals(p.optString("to"));}
    String small(String s){return s.length()>260?s.substring(0,259)+"…":s;}
    String desc(JSONObject p){
        if(!p.optBoolean("whole"))return p.optString("name",p.optString("file"));
        return p.optString("file")+"   ·   "+p.optInt("ranges")+"곳";
    }
    String mainHeading(){
        if(!connected||!online.contains(current))return "연결을 확인해 주세요";
        if(faults.contains(current))return "변경을 막았어요";
        if(item==null)return "새 요청을 기다리고 있어요";
        if(!navWarning.isEmpty())return "요청을 다시 확인하세요";
        if(restored(item))return "승인 전으로 복구했어요";
        if(pendingSave(item))return "PC에서 대조하고 있어요";
        if(held(item))return "복구를 보류했어요";
        if(saved(item))return "선택한 부분만 저장했어요";
        if(pending(item))return "저장할 변경을 고르세요";
        return "반영을 보류했어요";
    }
    void draw(boolean top){
        header();navigation();
        body.removeAllViews();foot.removeAllViews();foot.setVisibility(View.GONE);submit=null;
        add(body,text(mainHeading(),21,INK,true),7);
        add(body,button("새로고침",false,v->{if(!busy){signature="";refresh();}}),9);
        if(!ReviewLink.enabled(this)||!ReviewLink.allowed(this)){
            LinearLayout row=card(body,12);
            add(row,text("이 앱에서 바로 알림 받기",16,FOREST,true),0);
            add(row,text("앱을 닫아도 요청과 결과를 받습니다. 연결 중에는 알림창에 상태가 표시됩니다.",14,SOFT,false),4);
            add(row,button("앱 알림 켜기",true,v->manage()),11);
        }
        if(!navWarning.isEmpty()){
            note(body,navWarning,true,12);
            add(body,button("최신 요청 보기",true,v->{navWarning="";switchPC(current);}),12);return;
        }
        if(!connected||!online.contains(current)){
            note(body,connected?pc(current)+"가 연결되면 저장할 수 있습니다.":"내 전용망에 연결한 뒤 다시 확인하세요.",true,12);
            add(body,button("다시 연결",true,v->refresh()),12);
        }
        if(faults.contains(current)){
            note(body,warnings.optString(current,"PC에서 파일과 첨부 연결을 다시 확인하세요."),true,13);
            return;
        }
        if(item==null){
            LinearLayout row=card(body,15);
            add(row,text("PC에서 시작하기",17,FOREST,true),0);
            add(row,text("PC 시작 창에서 C를 눌러 Codex를 열거나 Proposals 폴더를 직접 수정하세요.",15,INK,false),8);
            add(row,text("파일을 직접 고치거나 원하는 부분만 고른 뒤 한 번 승인하세요. 다른 PC와 원래 프로젝트는 그대로 남습니다.",15,SOFT,false),9);
            note(body,"사진과 첨부를 대조하고 저장 직전에 백업합니다. 새 작업 전에는 마지막 저장을 되돌릴 수 있어요.",false,14);
            scroll.scrollTo(0,0);return;
        }
        Set<String> names=new HashSet<>();int count=0;
        for(int n=0;n<parts().length();n++){
            JSONObject p=parts().optJSONObject(n);names.add(p.optString("file"));count+=p.optInt("ranges",1);
        }
        String sub="Codex   ·   "+names.size()+"개 파일   ·   "+count+"곳 변경";
        if(!pending(item)&&item.has("actor"))sub=slot(item.optString("actor"))+"에서 선택   ·   "+pc(current)+" 사본";
        add(body,text(sub,14,SOFT,false),4);
        if(pending(item)&&item.optInt("blocked")>0)note(body,"이 제안에서 누락이 감지됐습니다. 함께 필요한 변경을 확인하세요.",true,11);
        if(!pending(item)){
            if(restored(item))note(body,"백업과 두 사본을 대조했습니다.",false,12);
            else if(pendingSave(item))note(body,"처리 결과가 확인되기 전에는 중복 저장하지 않습니다.",false,12);
            else if(held(item))note(body,"PC에 새 작업이 있어 덮어쓰지 않았습니다.",true,12);
            else if(saved(item))note(body,"두 사본이 선택한 내용과 일치합니다.",false,12);
            else note(body,"PC 파일과 처리 상태를 확인하세요. 승인 요청을 다시 보내지 않았습니다.",true,12);
        }
        for(int n=0;n<parts().length();n++)renderPart(parts().optJSONObject(n));
        if(pending(item)){
            add(body,text("선택하지 않은 부분은 바뀌지 않습니다.",13,SOFT,false),13);
            submit=button("선택한 부분 승인",true,this::approve);
            selectionSummary=add(foot,text("",14,FOREST,true),1);
            selectionSummary.setMaxLines(2);selectionSummary.setEllipsize(TextUtils.TruncateAt.END);
            selectionSummary.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            status=add(foot,text("",13,SOFT,false),1);
            status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            add(foot,submit,7);foot.setVisibility(View.VISIBLE);updateAction();
        }else if(saved(item)&&item.optBoolean("canUndo")&&!pendingSave(item)&&!restored(item)){
            submit=add(foot,button("승인 전으로 되돌리기",true,v->askUndo()),1);
            foot.setVisibility(View.VISIBLE);enabled(submit,connected&&online.contains(current)&&!busy);
        }
        if(top)scroll.post(()->scroll.scrollTo(0,0));
    }

    void renderPart(JSONObject p){
        boolean locked=p.optBoolean("locked"),whole=p.optBoolean("whole"),select=selected(codeOf(p)),
                write=pending(item)&&!locked,canEdit=write&&p.optBoolean("text");
        String key=codeOf(p);boolean scratch=store.contains(scratch(p));
        LinearLayout card=card(body,12);
        if(select)card.setBackground(shape(0xffecfaf2,0xff79bf9c,15));
        LinearLayout top=add(card,box(true),0);
        if(write&&!whole){
            CheckBox pick=new CheckBox(this);pick.setChecked(select);
            pick.setButtonTintList(ColorStateList.valueOf(GREEN));pick.setMinWidth(dp(48));pick.setMinHeight(dp(48));
            pick.setContentDescription(desc(p)+" 선택");pick.setEnabled(!busy);
            pick.setFilterTouchesWhenObscured(true);
            pick.setOnClickListener(v->{
                if(!v.isAttachedToWindow()||editor!=null||confirmation!=null)return;
                accept(p,pick.isChecked(),pick.isChecked()?edit(p):null);
            });
            add(top,pick,0);
        }
        LinearLayout copy=flex(top,box(false),0);
        String title=desc(p);
        add(copy,text(title,16,INK,true),0);
        JSONArray lines=p.optJSONArray("lines");
        String caption=p.optString("file")+(lines!=null&&lines.length()>0?"   ·   "+lines.optInt(0)+"행":"");
        add(copy,text(whole?p.optString("name"):caption,12,SOFT,false),3);
        // Names and line numbers are read-only. Only the checkbox or an explicit edit selects a part.
        if(canEdit){
            Button editButton=add(top,button(whole?"열기":scratch?"이어서 수정":changed(p)?"다시 수정":"직접 수정",false,v->editText(p)),5);
            editButton.setTextSize(14);inset(editButton,11,7);enabled(editButton,!busy);
        }else if(!write){
            add(top,text(locked?"보호됨":select?(restored(item)?"복원":"선택"):"유지",13,select?GREEN:SOFT,true),6);
        }
        if(whole){
            if(select&&edit(p) instanceof JSONObject){
                JSONObject edits=(JSONObject)edit(p);
                add(card,text(edits.optJSONArray("picked").length()+"곳 선택"+(changed(p)?"   ·   직접 수정":""),14,GREEN,true),10);
                if(write)add(card,button("이 파일 선택 해제",false,v->accept(p,false,null)),10);
            }else if(write) add(card,text("파일을 열어 변경된 줄을 비교하고 선택하세요.",14,SOFT,false),10);
            if(write&&scratch)note(card,"저장하지 않은 입력이 있습니다. 열어서 확인하세요.",true,9);
        }else{
            String old=p.optString("from"),next=shown(p);
            if(!pending(item)&&!select)next=old;
            if(restored(item)){String a=next;next=old;old=a;}
            if(old.equals(next)){add(card,text(small(old),15,SOFT,false),9);}
            else{
                add(card,text("기존    "+small(old),14,SOFT,false),9);
                add(card,text((restored(item)?"복원    ":saved(item)?"저장    ":changed(p)?"수정    ":"제안    ")+small(next),16,GREEN,true),5);
            }
            if(write&&scratch)note(card,"입력 중인 내용이 있습니다. 직접 수정을 마쳐 주세요.",true,8);
            if(old.length()>260||next.length()>260){
                final String both="기존\n"+old+"\n\n변경\n"+next;
                add(card,button("전체 내용 보기",false,v->new AlertDialog.Builder(this).setTitle(desc(p)).setMessage(both).setPositiveButton("확인",null).show()),10);
            }
        }
    }
    String scratch(JSONObject p){return "draft."+current+"."+item.optString("rev")+"."+codeOf(p);}
    boolean unfinished(){
        if(!pending(item))return false;
        for(int i=0;i<parts().length();i++)if(store.contains(scratch(parts().optJSONObject(i))))return true;
        return false;
    }
    // Count the actual chosen ranges, never every proposal in a selected file.
    static final class Selection {
        final List<String> names=new ArrayList<>(),details=new ArrayList<>();
        int count;
    }
    Selection selection(){
        Selection scope=new Selection();
        for(int n=0;n<parts().length();n++){
            JSONObject p=parts().optJSONObject(n);
            if(!selected(codeOf(p)))continue;
            String name=desc(p),detail;
            if(p.optBoolean("whole")){
                if(!(edit(p) instanceof JSONObject))return null;
                JSONArray ranges=((JSONObject)edit(p)).optJSONArray("picked");
                if(ranges==null||ranges.length()==0)return null;
                scope.count+=ranges.length();
                name=p.optString("file")+" "+ranges.length()+"곳";
                detail=name+(changed(p)?" · 직접 수정":"");
            }else{
                scope.count++;
                detail=name+(changed(p)?" · 직접 수정":" · 제안")+"\n"+small(shown(p));
            }
            scope.names.add(name);scope.details.add(detail);
        }
        return scope.names.size()==selectedCount()?scope:null;
    }
    boolean ready(){
        return !busy&&!reading&&connected&&pending(item)&&choice!=null&&selectedCount()>0
            &&current.equals(item.optString("pc"))&&item.optString("rev").equals(choice.optString("rev"))
            &&online.contains(current)&&!faults.contains(current)&&navWarning.isEmpty()&&!unfinished()
            &&!seal.isEmpty()&&choice.toString().equals(checkedChoice);
    }
    void updateAction(){
        if(!pending(item)||submit==null)return;
        Selection scope=selection();
        int picks=selectedCount(),blocks=scope==null?0:scope.count;
        selectionSummary.setVisibility(blocks>0?View.VISIBLE:View.GONE);
        if(blocks>0)selectionSummary.setText("저장 대상  ·  "+String.join(", ",scope.names));
        boolean ok=blocks>0&&ready();
        if(busy)status.setText("PC에서 저장 결과를 대조하고 있습니다.");
        else if(!connected||!online.contains(current))status.setText("PC에 다시 연결한 뒤 선택을 확인하세요.");
        else if(unfinished())status.setText("진행 중인 수정을 마치거나 임시 입력을 버려 주세요.");
        else if(!message.isEmpty())status.setText(message);
        else if(picks==0)status.setText("파일을 열어 저장할 줄을 고르세요.");
        else if(blocks==0)status.setText("선택을 다시 확인해 주세요.");
        else if(!seal.isEmpty())status.setText(pc(current)+" 사본에 선택한 줄만 저장합니다. 나머지 제안은 제외됩니다.");
        else status.setText("PC에서 누락과 연결을 확인하고 있습니다.");
        status.setTextColor(!message.isEmpty()?ALERT:SOFT);
        submit.setText(busy?"저장 확인 중…":blocks==0?"저장할 부분을 선택하세요":
            (blocks==1?"1곳 승인":blocks+"곳 확인")+"  ·  "+pc(current));
        enabled(submit,ok);
    }
    void schedulePreview(){
        if(!pending(item)||selectedCount()==0||!online.contains(current)||!connected||busy||unfinished())return;
        final int rev=version;
        JSONObject selected=copy(choice);
        String id=item.optString("id"),k=current;previewing=true;
        main.postDelayed(()->{
            if(rev!=version||busy||editor!=null)return;
            query(()->post("/preview",obj("via",k,"id",id,"choice",selected)),r->{
                if(rev!=version||busy)return;
                previewing=false;
                if(k.equals(r.optString("checkedPC"))&&r.optBoolean("ok")&&r.optString("seal").matches("[a-f0-9]{64}")){
                    seal=r.optString("seal");checkedChoice=selected.toString();message="";
                }else{
                    Set<String> missing=new LinkedHashSet<>();
                    JSONArray issues=r.optJSONArray("issues");
                    for(int x=0;issues!=null&&x<issues.length();x++){
                        JSONObject issue=issues.optJSONObject(x);
                        if(issue!=null)fillSet(missing,issue.optJSONArray("missing"));
                    }
                    List<String> required=new ArrayList<>();
                    for(int x=0;x<parts().length();x++)if(missing.contains(codeOf(parts().optJSONObject(x))))required.add(desc(parts().optJSONObject(x)));
                    message=required.isEmpty()?"기존 기능과 충돌합니다. 관련 항목을 다시 확인하세요.":String.join(", ",required)+"도 함께 선택하세요.";
                }
                updateAction();
            },e->{if(rev==version){previewing=false;message=explain(e);updateAction();}});
        },350);
    }
    void approve(View source){
        if(!resumed||source!=submit||!source.isAttachedToWindow()||!source.isEnabled()
          ||editor!=null||confirmation!=null||!ready())return;
        Selection scope=selection();
        if(scope==null||scope.count==0)return;
        final int generation=version;
        final String machine=current,id=item.optString("id"),reviewed=checkedChoice,stamp=seal;
        final JSONObject payload=obj("via",machine,"id",id,"choice",copy(choice),"seal",stamp);
        if(scope.count==1){decide("/api",payload);return;}
        AlertDialog dialog=new AlertDialog.Builder(this)
            .setTitle(pc(machine)+" · "+scope.count+"곳을 저장할까요?")
            .setMessage(String.join("\n\n",scope.details)+"\n\n한 곳만 저장하려면 ‘다시 선택’을 눌러 체크를 해제하세요.")
            .setNegativeButton("다시 선택",null)
            .setPositiveButton(scope.count+"곳 저장",(d,which)->{
                if(confirmation!=d||!resumed||editor!=null||generation!=version||source!=submit
                  ||!source.isAttachedToWindow()||!ready()||!machine.equals(current)
                  ||!id.equals(item.optString("id"))||!reviewed.equals(checkedChoice)||!stamp.equals(seal)){
                    pop("요청을 다시 확인해 주세요. 저장하지 않았습니다.");return;
                }
                confirmation=null;
                decide("/api",payload);
            }).create();
        confirmation=dialog;
        dialog.setOnDismissListener(d->{if(confirmation==d)confirmation=null;});
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
    }
    void askUndo(){
        if(busy||!connected||item==null||!item.optBoolean("canUndo"))return;
        final String id=item.optString("id"),machine=current;
        List<String> chosen=new ArrayList<>();
        for(int i=0;i<parts().length();i++)if(selected(codeOf(parts().optJSONObject(i))))chosen.add(desc(parts().optJSONObject(i)));
        new AlertDialog.Builder(this).setTitle("승인 전으로 되돌릴까요?")
         .setMessage(pc(machine)+" 사본의 최근 저장 한 건을 복구합니다.\n\n"+String.join("\n",chosen)+"\n\nPC에서 이후에 편집했다면 복구를 중단합니다.")
         .setNegativeButton("취소",null).setPositiveButton("백업으로 복구",(d,w)->{
             if(!busy&&item!=null&&current.equals(machine)&&id.equals(item.optString("id"))&&item.optBoolean("canUndo"))decide("/undo",obj("via",machine,"id",id));
         }).show();
    }
    void decide(String path,JSONObject payload){
        if(busy)return;
        busy=true;version++;clearCheck();draw(false);
        if("/undo".equals(path)&&submit!=null)submit.setText("백업 대조 중…");
        query(()->post(path,payload),r->finishDecision(null),this::finishDecision);
    }
    void finishDecision(Exception e){
        busy=false;signature="";clearCheck();header();
        if(e!=null)pop("다시 보내지 않고 PC 결과를 확인합니다. "+explain(e));
        refresh();
    }

    void editText(JSONObject p){
        if(editor!=null||busy||!pending(item))return;
        boolean whole=p.optBoolean("whole"),multi=whole||!p.optString("kind").isEmpty();
        String key=scratch(p),base=shown(p),start=store.getString(key,base);
        final String machine=current,id=item.optString("id"),revision=item.optString("rev");
        final Dialog d=new Dialog(this,android.R.style.Theme_Material_Light_NoActionBar);
        handleConflict=false;editor=d;version++;clearCheck();
        LinearLayout sheet=box(false);sheet.setBackgroundColor(BG);
        sheet.setOnApplyWindowInsetsListener((v,w)->{
            Insets safe=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(safe.left+dp(pad()),safe.top+dp(10),safe.right+dp(pad()),safe.bottom+dp(10));return w;
        });
        LinearLayout title=add(sheet,box(true),0);
        LinearLayout titleBox=flex(title,box(false),0);
        add(titleBox,text(pc(current)+"  ·  "+p.optString("file"),13,SOFT,false),0);
        add(titleBox,text(p.optString("name")+" 직접 수정",19,FOREST,true),3);
        add(title,button("닫기",false,v->d.dismiss()),8);
        TextView prompt=add(sheet,text(whole?"문서나 코드를 고친 뒤 변경을 비교하세요.":"기존    "+small(p.optString("from")),14,SOFT,false),12);
        prompt.setMaxLines(3);prompt.setEllipsize(TextUtils.TruncateAt.END);
        FrameLayout area=new FrameLayout(this);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(MATCH,0,1);lp.topMargin=dp(12);sheet.addView(area,lp);
        EditText field=new EditText(this);field.setTextSize(17);field.setGravity(Gravity.START|Gravity.TOP);
        field.setBackground(shape(WHITE,GREEN,13));inset(field,13,13);field.setTextColor(INK);
        field.setHint("수정할 내용을 입력하세요");field.setHintTextColor(SOFT);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS|(multi?InputType.TYPE_TEXT_FLAG_MULTI_LINE:0));
        field.setImeOptions(EditorInfo.IME_FLAG_NO_EXTRACT_UI|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|(multi?EditorInfo.IME_ACTION_NONE:EditorInfo.IME_ACTION_DONE));
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        field.setContentDescription(p.optString("name")+" 입력");
        if(p.optString("file").endsWith(".mjs")||p.optString("file").endsWith(".css"))field.setTypeface(Typeface.MONOSPACE);
        field.setHorizontallyScrolling(false);field.setVerticalScrollBarEnabled(true);
        field.setText(start.replace("\r\n","\n"));
        int pos=field.length();
        if(whole){
            String a=p.optString("from").replace("\r\n","\n"),b=field.getText().toString();
            pos=0;while(pos<Math.min(a.length(),b.length())&&a.charAt(pos)==b.charAt(pos))pos++;
        }
        field.setSelection(pos);
        area.addView(field,new FrameLayout.LayoutParams(MATCH,MATCH));
        ScrollView review=new ScrollView(this);LinearLayout rows=box(false);review.addView(rows);area.addView(review);review.setVisibility(View.GONE);
        TextView local=add(sheet,text(store.contains(key)?"임시 입력을 불러왔습니다.":"선택한 뒤 승인해야 PC에 저장됩니다.",13,SOFT,false),8);
        LinearLayout actions=add(sheet,box(true),9);
        Button cancel=add(actions,button("입력 버리기",false,v->{
            store.edit().remove(key).apply();d.dismiss();
        }),0);
        Button apply=flex(actions,button(whole?"변경 비교":"선택에 반영",true,null),9);
        Button back=add(actions,button("다시 수정",false,null),0);back.setVisibility(View.GONE);
        Button use=flex(actions,button("선택에 반영",true,null),9);use.setVisibility(View.GONE);
        field.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(Editable s){
                boolean valid=s.length()<=65536;
                if(valid)store.edit().putString(key,s.toString()).apply();
                local.setText(valid?s.length()+"자   ·   이 기기에 임시 저장":"PC의 64 KiB 제한을 초과해 임시 저장을 보류했습니다.");
                local.setTextColor(valid?SOFT:ALERT);enabled(apply,valid);
            }
        });
        apply.setOnClickListener(v->{
            if(handleConflict){pop("PC 변경이 감지됐습니다. 최신 요청을 다시 확인하세요.");d.dismiss();return;}
            String input=field.getText().toString();
            if(input.isBlank()){local.setText("내용을 입력하세요.");return;}
            if(p.optString("from").contains("\r\n"))input=input.replace("\r\n","\n").replace("\n","\r\n");
            if(input.equals(p.optString("from"))){local.setText("변경 전과 같습니다. 제안과 다르게 입력할 수 있어요.");return;}
            final String value=input;
            if(!whole){
                store.edit().remove(key).apply();accept(p,true,value.equals(p.optString("to"))?null:value);d.dismiss();
                return;
            }
            enabled(apply,false);enabled(cancel,false);field.setEnabled(false);local.setText("변경된 줄을 계산하고 있습니다.");
            getSystemService(InputMethodManager.class).hideSoftInputFromWindow(field.getWindowToken(),0);
            query(()->post("/native",obj("via",machine,"action","diff","id",id,"rev",revision,"key",codeOf(p),"text",value)),r->{
                if(!d.isShowing())return;
                enabled(apply,true);enabled(cancel,true);field.setEnabled(true);
                JSONArray diffs=r.optJSONArray("ranges");
                if(diffs==null||diffs.length()==0||!value.equals(r.optString("text"))){
                    local.setText("선택할 변경이 없습니다.");return;
                }
                prompt.setText("바뀐 "+diffs.length()+"곳 중 저장할 부분을 체크하세요.");
                field.setVisibility(View.GONE);review.setVisibility(View.VISIBLE);
                apply.setVisibility(View.GONE);cancel.setVisibility(View.GONE);back.setVisibility(View.VISIBLE);use.setVisibility(View.VISIBLE);
                rows.removeAllViews();
                final TreeSet<Integer> picked=new TreeSet<>();
                if(edit(p) instanceof JSONObject&&value.equals(shown(p))){
                    JSONArray a=((JSONObject)edit(p)).optJSONArray("picked");
                    for(int i=0;a!=null&&i<a.length();i++)picked.add(a.optInt(i));
                }
                Runnable showCount=()->{local.setText(picked.size()+" / "+diffs.length()+"곳 선택");enabled(use,!picked.isEmpty());};
                for(int i=0;i<diffs.length();i++){
                    final int ix=i;
                    JSONObject change=diffs.optJSONObject(i);
                    LinearLayout row=card(rows,i==0?0:9);CheckBox pick=new CheckBox(this);
                    // The diff and line number are read-only. Only the checkbox changes the selection.
                    String line=change.optInt("line")+"행부터";
                    LinearLayout heading=add(row,box(true),0);
                    pick.setContentDescription(line+" 선택");pick.setFilterTouchesWhenObscured(true);
                    pick.setMinWidth(dp(48));pick.setMinHeight(dp(48));
                    pick.setButtonTintList(ColorStateList.valueOf(GREEN));pick.setChecked(picked.contains(i));
                    add(heading,pick,0);flex(heading,text(line,15,INK,true),0);
                    String old=change.optString("from"),next=change.optString("to");
                    if(!old.isEmpty())add(row,text("기존\n"+old,14,SOFT,false),7);
                    add(row,text(next.isEmpty()?"삭제 예정":"변경\n"+next,15,next.isEmpty()?ALERT:GREEN,true),7);
                    pick.setOnCheckedChangeListener((b,yes)->{if(yes)picked.add(ix);else picked.remove(ix);showCount.run();});
                }
                review.scrollTo(0,0);showCount.run();
                use.setOnClickListener(b->{
                    if(picked.isEmpty()||handleConflict)return;
                    JSONArray a=new JSONArray();for(int n:picked)a.put(n);
                    store.edit().remove(key).apply();accept(p,true,obj("text",value,"picked",a));d.dismiss();
                });
            },e->{
                if(!d.isShowing())return;
                enabled(apply,true);enabled(cancel,true);field.setEnabled(true);
                local.setText(explain(e));local.setTextColor(ALERT);
            });
        });
        back.setOnClickListener(v->{
            prompt.setText("직접 고친 뒤 다시 비교하면 선택을 확인할 수 있습니다.");
            review.setVisibility(View.GONE);field.setVisibility(View.VISIBLE);
            apply.setVisibility(View.VISIBLE);cancel.setVisibility(View.VISIBLE);
            back.setVisibility(View.GONE);use.setVisibility(View.GONE);field.requestFocus();
        });
        d.setContentView(sheet);
        Window w=d.getWindow();w.setDecorFitsSystemWindows(false);
        w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|(whole?WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN:WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE));
        d.setOnDismissListener(x->{
            if(editor==d)editor=null;
            if(!isFinishing()&&!isDestroyed()){
                signature="";refresh();
            }
        });
        d.show();field.requestFocus();
        if(!whole)field.post(()->getSystemService(InputMethodManager.class).showSoftInput(field,InputMethodManager.SHOW_IMPLICIT));
    }
}

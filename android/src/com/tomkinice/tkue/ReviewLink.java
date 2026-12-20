package com.tomkinice.tkue;
import java.util.Map;
import java.util.LinkedHashMap;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.graphics.Color;
import android.os.*;
import android.service.notification.StatusBarNotification;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static com.tomkinice.tkue.Host.*;

public final class ReviewLink extends Service {
    static final String LINK="connection",REQUEST="review",RESULT="receipt";
    static final String CHANGED="com.tomkinice.tkue.CHANGED";
    static final int ONGOING=20;
    static volatile String status="꺼짐";
    static volatile boolean running=false;
    private volatile boolean stop=false;
    private String last;
    private final Map<String,Thread> threads=new LinkedHashMap<>();
    private final Map<String,Host> hosts=new LinkedHashMap<>();
    private final Handler handler=new Handler(Looper.getMainLooper());
    private NotificationManager manager;
    private SharedPreferences saved;
    static boolean enabled(Context c){return prefs(c).getBoolean("listen",false);}
    static boolean allowed(Context c){
        NotificationManager m=c.getSystemService(NotificationManager.class);
        if(c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED||!m.areNotificationsEnabled())return false;
        for(String id:new String[]{REQUEST,RESULT}){
            NotificationChannel n=m.getNotificationChannel(id);
            if(n!=null&&n.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
        }
        return true;
    }
    static void channels(Context c){
        NotificationManager m=c.getSystemService(NotificationManager.class);
        NotificationChannel link=new NotificationChannel(LINK,"PC 연결 상태",NotificationManager.IMPORTANCE_LOW);
        link.setShowBadge(false);link.setSound(null,null);link.enableVibration(false);
        NotificationChannel jobs=new NotificationChannel(REQUEST,"승인 요청과 보호 경고",NotificationManager.IMPORTANCE_HIGH);
        jobs.setDescription("등록한 PC에서 온 사본 검토 요청과 보호 알림");
        NotificationChannel receipts=new NotificationChannel(RESULT,"저장과 복구 결과",NotificationManager.IMPORTANCE_DEFAULT);
        for(NotificationChannel n:new NotificationChannel[]{jobs,receipts,link})n.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        m.createNotificationChannels(Arrays.asList(link,jobs,receipts));
    }
    static void start(Context c){
        if(allowed(c)){
            prefs(c).edit().putBoolean("listen",true).apply();
            c.startForegroundService(new Intent(c,ReviewLink.class));
        }
    }
    static void stopLocal(Context c){
        prefs(c).edit().putBoolean("listen",false).apply();
        c.stopService(new Intent(c,ReviewLink.class));
        NotificationManager m=c.getSystemService(NotificationManager.class);
        for(String k:PCS)m.cancel(k,41);
    }
    static void broadcast(Context c){c.sendBroadcast(new Intent(CHANGED).setPackage(c.getPackageName()));}
    @Override public IBinder onBind(Intent i){return null;}
    @Override public void onCreate(){
        super.onCreate();manager=getSystemService(NotificationManager.class);saved=prefs(this);channels(this);
    }
    @Override public int onStartCommand(Intent i,int flags,int id){
        if(!enabled(this)||!allowed(this)){stopSelf();return START_NOT_STICKY;}
        if(!running||threads.isEmpty()){
            stop=false;running=true;status="연결 중";
            Notification n=line(status);
            if(Build.VERSION.SDK_INT>=34)startForeground(ONGOING,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ONGOING,n);
            for(String pc:PCS)if(paired(pc)){
                Host h=new Host(pc);
                hosts.put(pc,h);
                Thread t=new Thread(()->runLink(pc,h),"tkue-listener-"+pc);
                threads.put(pc,t);t.start();
            }
            if(threads.isEmpty())stopSelf();
        }
        return START_STICKY;
    }
    @Override public void onDestroy(){
        stop=true;running=false;status="꺼짐";handler.removeCallbacksAndMessages(null);
        for(Thread t:threads.values())t.interrupt();
        for(Host h:hosts.values())new Thread(h::cancel,"tkue-disconnect").start();
        stopForeground(STOP_FOREGROUND_REMOVE);broadcast(this);super.onDestroy();
    }
    private Notification.Builder base(String channel){
        return new Notification.Builder(this,channel).setSmallIcon(R.drawable.small)
               .setColor(Color.rgb(0,107,85)).setVisibility(Notification.VISIBILITY_PRIVATE);
    }
    private Notification line(String msg){
        PendingIntent open=PendingIntent.getActivity(this,1,new Intent(this,MainActivity.class),
                 PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return base(LINK).setContentTitle("Tkue AI승인함  ·  "+msg).setContentText("PC 사본의 요청을 받습니다. 탭해서 관리하세요.")
                .setContentIntent(open).setCategory(Notification.CATEGORY_SERVICE)
                .setShowWhen(false).setOnlyAlertOnce(true).setOngoing(true)
                .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE).build();
    }
    private synchronized void state(String s){
        if(stop||s.equals(last))return;
        last=s;status=s;
        manager.notify(ONGOING,line(s));broadcast(this);
    }
    private boolean appears(String k,String ref){
        for(StatusBarNotification n:manager.getActiveNotifications()){
            if(n.getId()==41&&k.equals(n.getTag())&&ref.equals(n.getNotification().extras.getString("tkue.ref")))return true;
        }return false;
    }
    private synchronized void show(JSONObject packet)throws Exception{
        String machine=packet.getString("pc"),p=packet.getString("phase"),id=packet.getString("id");
        if(!isPC(machine)||!isId(id)||!PHASES.contains(p))throw new Problem("denied");
        String key="shown."+machine,ref=id+"."+p;
        if(stop||!enabled(this))return;
        if(ref.equals(saved.getString(key,"")))return;
        if(!appears(machine,ref)){
            boolean request="request".equals(p);
            String message=request?"변경 내용을 열어 저장할 부분을 선택하세요.":
              "saved".equals(p)?"선택한 부분을 저장하고 대조했습니다. 열어서 확인하거나 되돌릴 수 있어요.":
              "restored".equals(p)?"승인 직전 파일로 복구하고 대조했습니다.":"파일을 그대로 두었습니다. 앱에서 원인을 확인하세요.";
            if(!allowed(this))throw new Problem("denied");
            Intent jump=new Intent(this,OpenReview.class).setAction(getPackageName()+"."+machine+"."+ref);
            jump.putExtra("pc",machine).putExtra("phase",p).putExtra("id",id);
            PendingIntent pi=PendingIntent.getActivity(this,42,jump,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Bundle meta=new Bundle();meta.putString("tkue.ref",ref);
            Notification n=base(("saved".equals(p)||"restored".equals(p))?RESULT:REQUEST)
                .setContentTitle(pc(machine)+" · "+phase(p)).setContentText(message)
                .setStyle(new Notification.BigTextStyle().bigText(message))
                .setCategory(Notification.CATEGORY_STATUS).setContentIntent(pi)
                .setAutoCancel(true).setWhen(packet.getLong("at")).setShowWhen(true).addExtras(meta)
                .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,
                    request?"변경 검토":"결과 보기",pi).build()).build();
            if(stop||!enabled(this))return;
            manager.notify(machine,41,n);
        }
        for(int i=0;i<9&&!appears(machine,ref)&&!stop;i++)Thread.sleep(105);
        if(stop)return;
        if(!appears(machine,ref)&&!ref.equals(saved.getString("opened."+machine,"")))throw new Problem("offline");
        saved.edit().putString(key,ref).putString("pendingDisplay."+machine,ref).commit();
    }
    static void pendingAcks(Context c)throws Exception{
        SharedPreferences prefs=prefs(c);
        for(String pc:PCS)for(String what:new String[]{"pendingDisplay.","pendingOpen."}){
            String key=what+pc,ref=prefs.getString(key,"");
            if(ref.length()<34)continue;
            String id=ref.substring(0,32),p=ref.substring(33);
            if(!isId(id)||!PHASES.contains(p))continue;
            try{post("/native",obj("via",pc,"action",what.contains("Display")?"display":"opened","id",id,"phase",p));}
            catch(Problem e){if(!"denied".equals(e.reason))throw e;}
            if(ref.equals(prefs.getString(key,"")))prefs.edit().remove(key).commit();
        }
    }
    private void runLink(String machine,Host network){
        String version="";
        long backoff=1800;
        boolean attach=true;
        while(!stop&&enabled(this)){
            try{
                if(!allowed(this)){handler.post(this::stopSelf);return;}
                if(attach){
                    JSONObject hello=network.call("/native",obj("action","start"));
                    if(!hello.optBoolean("active"))throw new Problem("denied");
                    attach=false;
                }
                pendingAcks(this);
                JSONObject v=network.call("/native",obj("action","wait","after",version));
                if(stop||!enabled(this))break;
                if(!v.getBoolean("active")){
                    saved.edit().putBoolean("listen",false).apply();
                    handler.post(this::stopSelf);return;
                }
                String rev=v.getString("version");
                state("승인함 연결됨");
                if(!version.equals(rev)){
                    Set<String> present=new HashSet<>();
                    JSONArray list=v.getJSONArray("items");
                    for(int i=0;i<list.length();i++){
                        JSONObject p=list.getJSONObject(i);
                        if(!machine.equals(p.getString("pc")))throw new Problem("denied");
                        present.add(machine);
                        show(p);
                    }
                    if(!present.contains(machine)&&saved.getString("shown."+machine,"").endsWith(".request"))
                        manager.cancel(machine,41);
                    version=rev;
                    broadcast(this);
                }
                pendingAcks(this);
                backoff=1800;
            }catch(Exception e){
                if(stop||Thread.currentThread().isInterrupted())return;
                state("연결 복구 중");
                version="";
                try{Thread.sleep(backoff);}catch(InterruptedException ex){return;}
                backoff=Math.min(backoff*2,45000);
            }
        }
    }
}

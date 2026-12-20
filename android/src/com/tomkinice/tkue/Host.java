package com.tomkinice.tkue;
import android.content.*;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

final class Host {
    static final String[] PCS={"mac","office"};
    static final Set<String> PHASES=Set.of("request","saved","restored","held","blocked");
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("tkue.profiles.v1",Context.MODE_PRIVATE);}
    static String pc(String id){return "mac".equals(id)?"Mac":"Windows";}
    static boolean isPC(String s){return "mac".equals(s)||"office".equals(s);}
    static boolean isId(String s){return s!=null&&s.matches("[a-f0-9]{32}");}
    static String slot(String s){return "내 기기";}
    static String phase(String s){switch(s){
        case "saved": return "저장 및 대조 완료";
        case "restored": return "복구 완료";
        case "request": return "승인 요청";
        case "held": return "반영 보류";
        default:return "변경 차단";
    }}
    static final class Problem extends IOException {
        final String reason;
        Problem(String reason){super("TKue");this.reason=reason;}
    }
    static JSONObject obj(Object... p){
        JSONObject j=new JSONObject();
        try{for(int i=0;i<p.length;i+=2)j.put((String)p[i],p[i+1]);}
        catch(JSONException ex){throw new IllegalArgumentException();}
        return j;
    }
    static void put(JSONObject j,String key,Object value){try{j.put(key,value);}catch(JSONException e){throw new IllegalArgumentException();}}
    static JSONObject copy(JSONObject j){try{return new JSONObject(j.toString());}catch(JSONException ex){throw new IllegalArgumentException();}}

    private static SharedPreferences storage;
    static void init(Context c){storage=prefs(c);}
    static boolean paired(String pc){
        return isPC(pc)&&storage.contains("token."+pc)&&storage.contains("origin."+pc);
    }
    static boolean any(){for(String pc:PCS)if(paired(pc))return true;return false;}
    static boolean safe(String origin){
        return origin!=null&&origin.length()<160&&origin.matches("https://[a-z0-9][a-z0-9-]{0,62}\\.[a-z0-9][a-z0-9-]{0,62}\\.ts\\.net:8479");
    }
    static String normalize(String input)throws Problem{
        String s=input.trim().toLowerCase(Locale.ROOT);
        if(s.endsWith("/"))s=s.substring(0,s.length()-1);
        if(!s.startsWith("https://"))s="https://"+s;
        if(!s.endsWith(":8479"))s+=":8479";
        if(!safe(s))throw new Problem("address");
        return s;
    }
    private final String origin,token,machine;
    Host(String pc){
        machine=pc;
        origin=storage.getString("origin."+pc,"");
        token=storage.getString("token."+pc,"");
    }
    private Host(String server,boolean isPair,String token){machine="";origin=server;this.token=token;}
    private Host(String server,boolean isPair){
        machine="";origin=server;token="";
    }
    static synchronized String pair(String address,String digits)throws Exception{
        if(!digits.matches("[0-9]{8}"))throw new Problem("pin");
        String origin=normalize(address);
        if(paired("mac")&&paired("office"))throw new Problem("full");
        JSONObject result=new Host(origin,true).call("/pair",obj("code",digits));
        String pc=result.getString("pc"),token=result.getString("token");
        if(!isPC(pc)||!token.matches("[a-f0-9]{64}"))throw new Problem("denied");
        if(paired(pc)){
            try{Host temp=new Host(origin,true,token);temp.call("/leave",obj());}catch(Exception ignore){}
            throw new Problem("full");
        }
        if(!storage.edit().putString("origin."+pc,origin).putString("token."+pc,token).putString("pc",pc).commit())
            throw new Problem("offline");
        return pc;
    }
    static synchronized void forget(String pc){
        SharedPreferences.Editor e=storage.edit();
        for(String k:storage.getAll().keySet())if(k.endsWith("."+pc)||k.startsWith("draft."+pc+"."))e.remove(k);
        e.commit();
    }
    static JSONObject post(String path,JSONObject body) throws Exception {
        String action=body.optString("action");
        if("/native".equals(path)&&"stop".equals(action))return obj("ok",true);
        if("/native".equals(path)&&"inbox".equals(action)){
            JSONArray online=new JSONArray(),tasks=new JSONArray(),faults=new JSONArray();
            JSONObject warnings=new JSONObject();
            // Each profile signs only its own requests. One slow machine cannot
            // prevent the other from delivering native notifications.
            java.util.List<java.util.concurrent.FutureTask<JSONObject>> calls=new ArrayList<>();
            java.util.List<String> names=new ArrayList<>();
            for(String pc:PCS)if(paired(pc)){
                Host h=new Host(pc);
                java.util.concurrent.FutureTask<JSONObject> f=new java.util.concurrent.FutureTask<>(()->h.call(path,obj("action","inbox")));
                calls.add(f);names.add(pc);new Thread(f,"tkue-inbox-"+pc).start();
            }
            for(int n=0;n<calls.size();n++){
                String pc=names.get(n);
                try{
                    JSONObject data=calls.get(n).get(7,java.util.concurrent.TimeUnit.SECONDS);
                    if(!pc.equals(data.optString("pc")))throw new Problem("denied");
                    JSONArray list=data.getJSONArray("tasks");
                    for(int i=0;i<list.length();i++){
                        JSONObject p=list.getJSONObject(i);
                        if(pc.equals(p.optString("pc"))&&isId(p.optString("id")))tasks.put(p);
                    }
                    if(data.getJSONArray("faults").length()>0){
                        faults.put(pc);put(warnings,pc,data.optString("reason"));
                    }
                    online.put(pc);
                }catch(Exception ignored){}
            }
            return obj("mode","copy","slot","android","tasks",tasks,"online",online,"faults",faults,"warnings",warnings);
        }
        String pc=body.optString("via");
        if(!paired(pc))throw new Problem("denied");
        return new Host(pc).call(path,body);
    }
    private volatile HttpsURLConnection active;
    void cancel(){HttpsURLConnection c=active;if(c!=null)c.disconnect();}
    JSONObject call(String path,JSONObject body) throws Exception {
        if(!safe(origin)||!Set.of("/native","/preview","/api","/undo","/pair","/leave").contains(path)
            ||("/pair".equals(path)?!token.isEmpty():!token.matches("[0-9a-f]{64}")))throw new Problem("denied");
        if(Looper.getMainLooper()==Looper.myLooper())throw new IllegalStateException();
        byte[] data=body.toString().getBytes(StandardCharsets.UTF_8);
        if(data.length>1048576)throw new Problem("size");
        HttpsURLConnection c=(HttpsURLConnection)new URL(origin+path).openConnection(Proxy.NO_PROXY);
        active=c;
        try{
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");c.setUseCaches(false);
            boolean listing="inbox".equals(body.optString("action"));
            c.setConnectTimeout(listing?3600:8500);
            c.setReadTimeout("wait".equals(body.optString("action"))?36000:listing?4700:18000);
            c.setRequestProperty("X-Tkue","android");
            c.setRequestProperty("User-Agent","Tkue-Android/0.9");
            if(!token.isEmpty())c.setRequestProperty("Authorization","Bearer "+token);
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("Accept","application/json");
            c.setDoOutput(true);c.setFixedLengthStreamingMode(data.length);
            try(OutputStream stream=c.getOutputStream()){stream.write(data);}
            int code=c.getResponseCode();
            if(code>=300&&code<400)throw new Problem("denied");
            if(code==403)throw new Problem("denied");
            String type=c.getContentType();
            if(type==null||!type.toLowerCase(Locale.ROOT).startsWith("application/json"))throw new Problem("offline");
            InputStream response=code==200?c.getInputStream():c.getErrorStream();
            if(response==null)throw new Problem("offline");
            try(InputStream in=response;ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(out.size()+n>6500000)throw new Problem("size");
                    out.write(buf,0,n);
                }
                JSONObject v=new JSONObject(out.toString("UTF-8"));
                if(code!=200||v.has("error"))throw new Problem(v.optString("error","offline"));
                String who=v.optString("slot","");
                if(!who.isEmpty()&&!"android".equals(who))throw new Problem("denied");
                return v;
            }
        }finally{active=null;c.disconnect();}
    }
    static String explain(Throwable error){
        String r=(error instanceof Problem)?((Problem)error).reason:"offline";
        switch(r){
            case "address":return "PC에 표시된 본인 Tailscale 주소를 확인하세요. 주소는 .ts.net:8479로 끝납니다.";
            case "pin":return "PC 시작 창의 여덟 자리 번호를 입력하세요.";
            case "full":return "같은 종류의 PC를 먼저 연결 해제하세요.";
            case "dependency":return "가져오기와 내보내기가 연결되지 않습니다. 관련된 변경을 함께 선택하세요.";
            case "denied":return "등록한 기기와 연결을 확인해 주세요. 이 앱은 내 전용망에서만 열립니다.";
            case "offline":return "연결이 끊겼습니다. Tailscale과 PC가 연결되면 다시 확인하세요.";
            case "stale":case "preview":case "already-checked":return "다른 기기나 PC에서 변경됐습니다. 최신 상태를 다시 확인해 주세요.";
            case "protected":case "scope":return "보호한 항목은 바꿀 수 없습니다.";
            case "missing-link":case "broken-link":return "사진이나 첨부파일을 찾을 수 없습니다. 연결을 복구해야 합니다.";
            case "incomplete":case "guard-blocked":case "contract":return "보호한 기능과 함께 필요한 변경이 빠졌습니다. 선택한 내용을 다시 검토하세요.";
            case "reference":return "연결에 필요한 변수나 함수가 빠졌습니다. 선언도 함께 선택하세요.";
            case "large-removal":return "기존 내용이 절반 이상 줄어 반영을 막았습니다.";
            case "sensitive":return "인증 정보로 보이는 내용을 먼저 지워 주세요.";
            case "external-review":return "외부 링크를 확인해 주세요.";
            case "busy":case "timeout":return "PC에서 처리 중입니다. 중복 저장을 피하려고 상태를 다시 확인합니다.";
            case "syntax":case "javascript":case "css":return "선택한 코드의 문법을 확인해 주세요.";
            case "text":case "edit":case "empty":case "no-change":return "입력값을 확인해 주세요. 기존과 다른 내용만 저장할 수 있습니다.";
            case "too-many":case "size":return "파일이나 수정 범위가 큽니다. 작업을 더 작게 나눠 주세요.";
            case "selection":return "저장할 부분을 하나 이상 고르세요.";
            default:return "이 변경은 사본의 허용 범위를 벗어납니다. PC에서 제안을 확인해 주세요.";
        }
    }
}
